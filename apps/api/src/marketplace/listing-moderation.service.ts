import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type { ModerationListing } from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import { previewAssetSelect, previewKey } from "../media/public-photos.js";
import { MediaStorage } from "../media/storage.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";

type Command =
  | { kind: "list"; cursor?: string }
  | { kind: "get"; id: string }
  | { kind: "approve"; id: string; version: number }
  | { kind: "reject"; id: string; version: number; reason: string };

const vehicleInclude = {
  variant: { include: { model: { include: { brand: true } } } },
};
const detailInclude = {
  ...vehicleInclude,
  media: {
    orderBy: { position: "asc" as const },
    include: { asset: { select: previewAssetSelect } },
  },
  // Draft rows would reveal when and how often the seller worked privately.
  history: {
    where: { toStatus: { not: "DRAFT" as const } },
    orderBy: { version: "asc" as const },
  },
  reviews: { orderBy: { listingVersion: "asc" as const } },
};

type Variant = {
  name: string;
  model: { name: string; brand: { name: string } };
} | null;
const vehicleLabel = (variant: Variant) =>
  variant
    ? `${variant.model.brand.name} ${variant.model.name} · ${variant.name}`
    : null;

type Row = Awaited<ReturnType<DbClient["listing"]["findUniqueOrThrow"]>> & {
  variant: Variant;
  media: { alt: string; asset: Parameters<typeof previewKey>[0] }[];
  history: {
    version: number;
    toStatus: ModerationListing["status"];
    actorUserId: string;
    createdAt: Date;
  }[];
  reviews: {
    decision: ModerationListing["reviews"][number]["decision"];
    reason: string | null;
    reviewerId: string;
    createdAt: Date;
  }[];
};

function view(row: Row): ModerationListing {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    vehicle: vehicleLabel(row.variant),
    year: row.year,
    odometerKm: row.odometerKm,
    city: row.city,
    askingPricePaise: row.askingPricePaise?.toString() ?? null,
    ownershipCount: row.ownershipCount,
    conditionNotes: row.conditionNotes,
    photos: row.media.map(({ alt }) => alt),
    history: row.history.map((entry) => ({
      version: entry.version,
      toStatus: entry.toStatus,
      actorId: entry.actorUserId,
      at: entry.createdAt.toISOString(),
    })),
    reviews: row.reviews.map((review) => ({
      decision: review.decision,
      reason: review.reason,
      reviewerId: review.reviewerId,
      at: review.createdAt.toISOString(),
    })),
  };
}

@Injectable()
export class ListingModerationService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    private readonly storage: MediaStorage,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  /** Short-lived links to sanitized photos, for an already authorised reviewer. */
  private async previewUrls(media: Row["media"]) {
    if (this.config.media.mode === "disabled") return undefined;
    return Promise.all(
      media.map(async ({ asset }) => {
        const key = previewKey(asset);
        return key ? this.storage.readUrl(key) : null;
      }),
    );
  }

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    const resourceId = "id" in command ? command.id.toLowerCase() : null;
    let userId: string | null = null;
    const event = (allowed: boolean) => ({
      data: {
        actorUserId: userId,
        scope: "ACCOUNT" as const,
        scopeId: userId ?? resourceId ?? requestId,
        resourceId,
        action: "LISTING_ACCESS" as const,
        outcome: allowed ? ("ALLOWED" as const) : ("DENIED" as const),
        requestId,
      },
    });
    try {
      const result = await this.db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: {
            authIssuer_authProviderId: {
              authIssuer: actor.issuer,
              authProviderId: actor.subject,
            },
          },
          include: {
            roles: {
              where: {
                active: true,
                scopeType: "GLOBAL",
                scopeId: null,
                role: { in: ["MODERATOR", "ADMIN"] },
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
          },
        });
        userId = user?.id ?? null;
        const deny = async (status: number, message: string) => {
          await tx.auditEvent.create(event(false));
          return { error: { status, message } };
        };
        if (!user || user.status !== "ACTIVE" || !user.roles.length)
          return deny(403, "Active moderator permission required");

        // A dealer's member, approved or not, has a stake in its listings.
        const ownDealers = (
          await tx.dealerMember.findMany({
            where: { userId: user.id, active: true },
            select: { dealerId: true },
          })
        ).map((member) => member.dealerId);

        if (command.kind === "list") {
          const rows = await tx.listing.findMany({
            where: {
              status: "PENDING_REVIEW",
              sellerUserId: { not: user.id },
              // notIn alone would also drop listings that have no dealer.
              OR: [{ dealerId: null }, { dealerId: { notIn: ownDealers } }],
              ...(command.cursor
                ? { id: { gt: command.cursor.toLowerCase() } }
                : {}),
            },
            orderBy: { id: "asc" },
            take: 21,
            include: vehicleInclude,
          });
          await tx.auditEvent.create(event(true));
          return {
            data: {
              items: rows.slice(0, 20).map((row) => ({
                id: row.id,
                version: row.version,
                vehicle: vehicleLabel(row.variant),
                city: row.city,
                submittedAt: row.updatedAt.toISOString(),
              })),
              nextCursor: rows.length > 20 ? rows[19]!.id : null,
            },
          };
        }

        const id = resourceId!;
        await tx.$queryRaw`SELECT id FROM listings WHERE id=${id}::uuid FOR UPDATE`;
        const row = await tx.listing.findUnique({
          where: { id },
          include: detailInclude,
        });
        // Own listings and never-submitted drafts are indistinguishable from missing.
        if (
          !row ||
          row.sellerUserId === user.id ||
          (row.dealerId && ownDealers.includes(row.dealerId)) ||
          (row.status !== "PENDING_REVIEW" && !row.reviews.length)
        )
          return deny(404, "Listing not found");
        if (command.kind === "get") {
          // After a decision the seller may be editing privately again.
          if (!["PENDING_REVIEW", "PUBLISHED", "REJECTED"].includes(row.status))
            return deny(404, "Listing not found");
          await tx.auditEvent.create(event(true));
          return { data: view(row), media: row.media };
        }
        if (row.status !== "PENDING_REVIEW" || row.version !== command.version)
          return deny(
            409,
            "This listing changed or was already reviewed. Reload the queue.",
          );
        if (command.kind === "approve") {
          // The database refuses these too; checking here tells the reviewer why.
          const approvable = await tx.listing.count({
            where: {
              id,
              seller: { status: "ACTIVE" },
              variant: {
                status: "PUBLISHED",
                model: { status: "PUBLISHED", brand: { status: "PUBLISHED" } },
              },
            },
          });
          if (!approvable)
            return deny(
              409,
              "This listing cannot be approved: its seller is no longer active or its vehicle is no longer published. Reject it instead.",
            );
        }
        await tx.$queryRaw`SELECT set_config('evone.actor_id',${user.id},true),set_config('evone.request_id',${requestId},true)`;
        // The review's database triggers publish or reject the listing and append history.
        await tx.listingReview.create({
          data: {
            listingId: id,
            listingVersion: command.version,
            reviewerId: user.id,
            decision: command.kind === "approve" ? "APPROVE" : "REJECT",
            reason: command.kind === "reject" ? command.reason : null,
            snapshot: {},
            requestId,
          },
        });
        await tx.auditEvent.create(event(true));
        const decided = await tx.listing.findUniqueOrThrow({
          where: { id },
          include: detailInclude,
        });
        return { data: view(decided), media: decided.media };
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      const previews =
        "media" in result && result.media
          ? await this.previewUrls(result.media)
          : undefined;
      return {
        data: previews
          ? { ...result.data, previewUrls: previews }
          : result.data,
        meta: { requestId },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("listing.moderation_failed", { requestId });
      // A trigger failure aborts its transaction; denial evidence needs a fresh one.
      try {
        await this.db.auditEvent.create(event(false));
      } catch {
        throw new ServiceUnavailableException();
      }
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        ["P2002", "P2003", "P2004", "P2010", "P2025", "P2034"].includes(
          String(error.code),
        )
      )
        throw new HttpException(
          "This listing or its references changed. Reload the queue.",
          409,
        );
      throw new ServiceUnavailableException();
    }
  }
}
