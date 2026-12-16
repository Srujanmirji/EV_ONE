import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type { Enquiry, EnquiryCreateRequest } from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { LocalEmailService } from "../identity/local-email.service.js";
import { reportError } from "../observability/telemetry.js";

const DAILY_LIMIT = 10;
const DAY_MS = 86_400_000;
const CONSENT_VERSION = "v1";

type Command =
  { kind: "list" } | ({ kind: "create"; id: string } & EnquiryCreateRequest);

const select = {
  id: true,
  listingId: true,
  status: true,
  createdAt: true,
} as const;
const view = (row: {
  id: string;
  listingId: string;
  status: Enquiry["status"];
  createdAt: Date;
}): Enquiry => ({ ...row, createdAt: row.createdAt.toISOString() });

@Injectable()
export class EnquiryService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    private readonly local: LocalEmailService,
  ) {}

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    try {
      const user = await this.buyer(actor);
      if (command.kind === "list") {
        const rows = await this.db.enquiry.findMany({
          where: { buyerUserId: user },
          orderBy: { createdAt: "desc" },
          take: 50,
          select,
        });
        return { data: rows.map(view), meta: { requestId } };
      }
      const created = await this.create(user, command).catch(
        async (error: unknown) => {
          if (error instanceof HttpException && error.getStatus() === 409)
            await this.retryNotice(user, command.id, requestId);
          throw error;
        },
      );
      return {
        data: view(await this.notifySeller(created, requestId)),
        meta: { requestId },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // The partial unique index is the last word on duplicates.
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      )
        throw duplicate();
      reportError("enquiry.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private async buyer(actor: AuthenticatedActor) {
    const user = await this.db.user.findFirst({
      where: {
        authIssuer: actor.issuer,
        authProviderId: actor.subject,
        status: "ACTIVE",
        roles: { some: activeGrant() },
      },
      select: { id: true },
    });
    if (!user) throw new HttpException("Active buyer permission required", 403);
    return user.id;
  }

  private create(
    buyerUserId: string,
    command: Extract<Command, { kind: "create" }>,
  ) {
    const id = command.id.toLowerCase();
    const published = {
      status: "PUBLISHED" as const,
      ...(this.config.NODE_ENV === "production" ? { isDemo: false } : {}),
    };
    return this.db.$transaction(async (tx) => {
      // Serialises one buyer's requests, so parallel requests cannot pass the count together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiry:${buyerUserId}`}, 0))`;
      // Holds the listing in its current state until the enquiry is stored.
      await tx.$queryRaw`SELECT id FROM listings WHERE id = ${id}::uuid FOR SHARE`;
      const listing = await tx.listing.findFirst({
        where: {
          id,
          ...published,
          seller: { status: "ACTIVE", roles: { some: activeGrant() } },
          variant: {
            ...published,
            model: { ...published, brand: published },
          },
        },
        select: { sellerUserId: true },
      });
      if (!listing) throw new HttpException("Listing not found", 404);
      if (listing.sellerUserId === buyerUserId)
        throw new HttpException("This is your own listing.", 409);
      const barred = await tx.enquiry.count({
        where: {
          buyerUserId,
          OR: [
            { sellerUserId: listing.sellerUserId, status: "BLOCKED" },
            { listingId: id, status: "SPAM" },
          ],
        },
      });
      if (barred)
        throw new HttpException(
          "You cannot send an enquiry on this listing.",
          409,
        );
      const open = await tx.enquiry.count({
        where: {
          listingId: id,
          buyerUserId,
          status: { in: ["NEW", "NOTIFIED", "ACKNOWLEDGED"] },
        },
      });
      if (open) throw duplicate();
      const recent = await tx.enquiry.count({
        where: {
          buyerUserId,
          createdAt: { gt: new Date(Date.now() - DAY_MS) },
        },
      });
      if (recent >= DAILY_LIMIT)
        throw new HttpException(
          "You have reached today's enquiry limit. Try again tomorrow.",
          429,
        );
      return tx.enquiry.create({
        data: {
          listingId: id,
          buyerUserId,
          sellerUserId: listing.sellerUserId,
          message: command.message,
          contactPhone: command.phone,
          consentVersion: CONSENT_VERSION,
          consentedAt: new Date(),
        },
        select,
      });
    });
  }

  /** A buyer's repeat attempt is the retry for a notice that failed earlier. */
  private async retryNotice(
    buyerUserId: string,
    listingId: string,
    requestId: string,
  ) {
    const unsent = await this.db.enquiry.findFirst({
      where: { buyerUserId, listingId: listingId.toLowerCase(), status: "NEW" },
      select,
    });
    if (unsent) await this.notifySeller(unsent, requestId);
  }

  /** The enquiry is already stored: a failed notice leaves it NEW instead of failing the buyer. */
  private async notifySeller(
    row: Parameters<typeof view>[0],
    requestId: string,
  ) {
    const notify = this.local.notify;
    if (!notify) {
      reportError("enquiry.notification_failed", { requestId });
      return row;
    }
    try {
      await notify(
        `enquiry-${row.id}.txt`,
        `You have a new enquiry on your EVONE listing ${row.listingId}.`,
      );
      return await this.db.enquiry.update({
        where: { id: row.id, status: "NEW" },
        data: { status: "NOTIFIED" },
        select,
      });
    } catch {
      reportError("enquiry.notification_failed", { requestId });
      return row;
    }
  }
}

function activeGrant() {
  return {
    active: true,
    scopeType: "GLOBAL" as const,
    scopeId: null,
    role: { in: ["USER" as const, "ADMIN" as const] },
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  };
}

function duplicate() {
  return new HttpException(
    "You already have an open enquiry on this listing.",
    409,
  );
}
