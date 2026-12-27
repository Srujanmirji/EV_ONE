import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type {
  AdminListingReport,
  AdminListingReportDecision,
  ListingReport,
  ListingReportCreate,
} from "@evone/contracts";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import { PublicListingRepository } from "./public-listing.repository.js";

export type ListingReportCommand =
  | ({ kind: "create"; listingId: string } & ListingReportCreate)
  | { kind: "list"; status: AdminListingReport["status"]; cursor?: string }
  | ({ kind: "decide"; id: string } & AdminListingReportDecision);
type StaffCommand = Exclude<ListingReportCommand, { kind: "create" }>;

// No reporter fields: nothing selected here can identify who sent a report.
const staffSelect = {
  id: true,
  listingId: true,
  category: true,
  note: true,
  status: true,
  createdAt: true,
  triagedAt: true,
  listing: {
    select: {
      slug: true,
      variant: {
        select: {
          name: true,
          model: {
            select: { name: true, brand: { select: { name: true } } },
          },
        },
      },
    },
  },
} as const;
type Row = Prisma.ListingReportGetPayload<{ select: typeof staffSelect }>;

function view({ listing, ...row }: Row): AdminListingReport {
  const { variant } = listing;
  return {
    ...row,
    listingSlug: listing.slug,
    listingTitle: variant
      ? `${variant.model.brand.name} ${variant.model.name} · ${variant.name}`
      : null,
    createdAt: row.createdAt.toISOString(),
    triagedAt: row.triagedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ListingReportService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    private readonly listings: PublicListingRepository,
  ) {}

  async run(
    actor: AuthenticatedActor,
    requestId: string,
    command: ListingReportCommand,
  ) {
    try {
      const user = await this.db.user.findUnique({
        where: {
          authIssuer_authProviderId: {
            authIssuer: actor.issuer,
            authProviderId: actor.subject,
          },
        },
        select: {
          id: true,
          status: true,
          roles: {
            where: {
              active: true,
              scopeType: "GLOBAL",
              scopeId: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { role: true },
          },
        },
      });
      const allowed =
        command.kind === "create" ? ["USER", "ADMIN"] : ["ADMIN", "MODERATOR"];
      const permitted =
        user?.status === "ACTIVE" &&
        user.roles.some((r) => allowed.includes(r.role));
      if (command.kind !== "create") {
        const result = await this.staff(
          user?.id ?? null,
          permitted,
          requestId,
          command,
        );
        // Thrown here, after the commit, so the denial stays in the audit log.
        if ("error" in result)
          throw new HttpException(result.error.message, result.error.status);
        return { data: result.data, meta: { requestId } };
      }
      if (!permitted) throw new HttpException("Permission required", 403);
      return {
        data: await this.create(user.id, command),
        meta: { requestId },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("listing.report_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private async create(
    reporterId: string,
    command: Extract<ListingReportCommand, { kind: "create" }>,
  ): Promise<ListingReport> {
    const listingId = command.listingId.toLowerCase();
    const found = await this.db.listing.findUnique({
      where: { id: listingId },
      select: { slug: true },
    });
    // The public page's own rule, so only what the public can see is reportable.
    if (!found || !(await this.listings.findListingBySlug(found.slug)))
      throw new HttpException("Listing not found", 404);
    // The partial unique index allows one open report per person and listing.
    const [row] = await this.db.listingReport.createManyAndReturn({
      data: [
        {
          listingId,
          reporterId,
          category: command.category,
          note: command.note ?? null,
        },
      ],
      skipDuplicates: true,
      select: {
        id: true,
        listingId: true,
        category: true,
        status: true,
        createdAt: true,
      },
    });
    if (!row)
      throw new HttpException(
        "You already have an open report for this listing",
        409,
      );
    return { ...row, createdAt: row.createdAt.toISOString() };
  }

  /** The read or decision and its audit row commit together. */
  private staff(
    userId: string | null,
    permitted: boolean,
    requestId: string,
    command: StaffCommand,
  ) {
    const resourceId =
      command.kind === "decide" ? command.id.toLowerCase() : null;
    return this.db.$transaction(async (tx) => {
      const audit = (outcome: "ALLOWED" | "DENIED") =>
        tx.auditEvent.create({
          data: {
            actorUserId: userId,
            scope: "ACCOUNT",
            scopeId: userId ?? resourceId ?? requestId,
            resourceId,
            action:
              command.kind === "list"
                ? "LISTING_REPORT_READ"
                : "LISTING_REPORT_DECIDE",
            outcome,
            requestId,
          },
        });
      const deny = async (status: number, message: string) => {
        await audit("DENIED");
        return { error: { status, message } };
      };
      if (!userId || !permitted) return deny(403, "Permission required");

      // Staff never see or decide reports on their own or their dealer's listings.
      const ownDealers = (
        await tx.dealerMember.findMany({
          where: { userId, active: true },
          select: { dealerId: true },
        })
      ).map((member) => member.dealerId);
      const listing = {
        sellerUserId: { not: userId },
        // notIn alone would also drop listings that have no dealer.
        OR: [{ dealerId: null }, { dealerId: { notIn: ownDealers } }],
      };

      if (command.kind === "list") {
        const order = command.status === "OPEN" ? "asc" : "desc";
        const cursor = command.cursor?.toLowerCase();
        const rows = await tx.listingReport.findMany({
          where: {
            status: command.status,
            listing,
            // Not `skip: 1`: the cursor row may have left the filter.
            ...(cursor ? { id: { not: cursor } } : {}),
          },
          orderBy: [{ createdAt: order }, { id: order }],
          ...(cursor ? { cursor: { id: cursor } } : {}),
          take: 21,
          select: staffSelect,
        });
        await audit("ALLOWED");
        const page = rows.slice(0, 20);
        return {
          data: {
            items: page.map(view),
            nextCursor: rows.length > 20 ? page.at(-1)!.id : null,
          },
        };
      }

      const id = resourceId!;
      const { count } = await tx.listingReport.updateMany({
        where: { id, status: "OPEN", listing },
        data: {
          status: command.status,
          triagedById: userId,
          triagedAt: new Date(),
        },
      });
      const row = await tx.listingReport.findFirst({
        where: { id, listing },
        select: staffSelect,
      });
      if (!row) return deny(404, "Report not found");
      if (!count) return deny(409, "This report was already closed");
      await audit("ALLOWED");
      return { data: view(row) };
    });
  }
}
