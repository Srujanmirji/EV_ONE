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
  | { kind: "list"; status: "PENDING_REVIEW" | "PUBLISHED"; cursor?: string }
  | { kind: "get"; id: string }
  | { kind: "approve"; id: string; version: number }
  | { kind: "reject"; id: string; version: number; reason: string }
  | { kind: "take-down"; id: string; version: number; reason: string };

const DECISIONS = {
  approve: "APPROVE",
  reject: "REJECT",
  "take-down": "TAKE_DOWN",
} as const;
/** Odometer readings this close suggest the same vehicle listed twice. */
const CLOSE_ODOMETER_KM = 1000;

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

/** The detail view with what a reviewer weighs alongside it. */
async function reviewView(
  tx: Pick<DbClient, "listing" | "listingDeclaration">,
  row: Row,
  reviewer: {
    sellerUserId: { not: string };
    OR: ({ dealerId: null } | { dealerId: { notIn: string[] } })[];
  },
): Promise<ModerationListing> {
  // Publishing raises the version after the declaration, so not an exact match.
  const declared = await tx.listingDeclaration.findFirst({
    where: { listingId: row.id, listingVersion: { lte: row.version } },
    orderBy: { listingVersion: "desc" },
  });
  const { odometerKm, city, variantId, year } = row;
  const alike = [
    ...(odometerKm === null
      ? []
      : [
          {
            odometerKm: {
              gte: odometerKm - CLOSE_ODOMETER_KM,
              lte: odometerKm + CLOSE_ODOMETER_KM,
            },
          },
        ]),
    ...(city === null
      ? []
      : [
          {
            city: {
              // Prisma passes this to ILIKE as a pattern, and sellers type it.
              equals: city.replace(/[\\%_]/g, "\\$&"),
              mode: "insensitive" as const,
            },
          },
        ]),
  ];
  // A hint for the reviewer only; nothing is decided from it.
  const possibleDuplicates =
    variantId && year && alike.length
      ? await tx.listing.findMany({
          where: {
            id: { not: row.id },
            variantId,
            year,
            // Never a draft that was not submitted.
            status: { in: ["PENDING_REVIEW", "PUBLISHED"] },
            sellerUserId: reviewer.sellerUserId,
            AND: [{ OR: reviewer.OR }, { OR: alike }],
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: 5,
          select: {
            id: true,
            slug: true,
            status: true,
            city: true,
            odometerKm: true,
            year: true,
          },
        })
      : [];
  return {
    ...view(row),
    declaration: declared
      ? {
          version: declared.declarationVersion,
          declaredAt: declared.declaredAt.toISOString(),
        }
      : null,
    possibleDuplicates,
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
        action:
          command.kind === "take-down"
            ? ("LISTING_TAKE_DOWN" as const)
            : ("LISTING_ACCESS" as const),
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

        // Nobody reviews their own listings or their dealer's.
        const independent = {
          sellerUserId: { not: user.id },
          // notIn alone would also drop listings that have no dealer.
          OR: [{ dealerId: null }, { dealerId: { notIn: ownDealers } }],
        };

        if (command.kind === "list") {
          const where = { ...independent, status: command.status };
          // Prisma would page from wherever a decided cursor row moved to.
          const cursor = command.cursor
            ? await tx.listing.findFirst({
                where: { ...where, id: command.cursor.toLowerCase() },
                select: { id: true },
              })
            : null;
          const rows = await tx.listing.findMany({
            where,
            // While pending, updatedAt is when the listing was submitted.
            orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
            ...(cursor ? { cursor, skip: 1 } : {}),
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
                status: row.status,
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
          return {
            data: await reviewView(tx, row, independent),
            media: row.media,
          };
        }
        // A takedown reviews the live listing; the others review a submission.
        const expected =
          command.kind === "take-down" ? "PUBLISHED" : "PENDING_REVIEW";
        if (row.status !== expected || row.version !== command.version)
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
        // The review's database triggers publish, reject or archive the listing and append history.
        await tx.listingReview.create({
          data: {
            listingId: id,
            listingVersion: command.version,
            reviewerId: user.id,
            decision: DECISIONS[command.kind],
            reason: command.kind === "approve" ? null : command.reason,
            snapshot: {},
            requestId,
          },
        });
        // A removed listing's seller must not keep the buyers' contact details.
        if (command.kind === "take-down")
          await tx.enquiry.updateMany({
            where: {
              listingId: id,
              status: { in: ["NEW", "NOTIFIED", "ACKNOWLEDGED"] },
            },
            data: { status: "CLOSED" },
          });
        await tx.auditEvent.create(event(true));
        const decided = await tx.listing.findUniqueOrThrow({
          where: { id },
          include: detailInclude,
        });
        return {
          data: await reviewView(tx, decided, independent),
          media: decided.media,
        };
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
