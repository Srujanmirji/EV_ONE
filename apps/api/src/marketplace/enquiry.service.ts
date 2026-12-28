import { RetryLaterException } from "../common/http-exception.filter.js";
import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  Enquiry,
  EnquiryCreateRequest,
  Favourite,
  SellerEnquiry,
  SellerEnquiryAction,
} from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { sellingEntityVisible } from "./public-listing.repository.js";
import { LocalEmailService } from "../identity/local-email.service.js";
import { verifiedEmail } from "../notices/verified-email.js";
import { reportError } from "../observability/telemetry.js";

const DAILY_LIMIT = 10;
// Enquiries one seller receives a day, so one seller cannot be flooded.
const SELLER_DAILY_LIMIT = 50;
const DAY_MS = 86_400_000;
// v2: the buyer shares their verified account email, not a phone number.
const CONSENT_VERSION = "v2";

type Command =
  | { kind: "list" }
  | ({ kind: "create"; id: string } & EnquiryCreateRequest)
  | { kind: "inbox" }
  | { kind: "act"; id: string; action: SellerEnquiryAction }
  | { kind: "favourites" }
  | { kind: "save"; id: string }
  | { kind: "unsave"; id: string };

const OPEN = ["NEW", "NOTIFIED", "ACKNOWLEDGED"] as const;
const transitions = {
  ACKNOWLEDGE: { to: "ACKNOWLEDGED", from: ["NEW", "NOTIFIED"] },
  CLOSE: { to: "CLOSED", from: OPEN },
  SPAM: { to: "SPAM", from: [...OPEN, "CLOSED"] },
  BLOCK: { to: "BLOCKED", from: [...OPEN, "CLOSED"] },
} as const;
const vehicleSelect = {
  select: {
    name: true,
    model: { select: { name: true, brand: { select: { name: true } } } },
  },
} as const;
const vehicleLabel = (
  variant: {
    name: string;
    model: { name: string; brand: { name: string } };
  } | null,
) =>
  variant
    ? `${variant.model.brand.name} ${variant.model.name} ${variant.name}`
    : "Vehicle";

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
// A buyer must not learn that the seller blocked or reported them.
const buyerView = (row: Parameters<typeof view>[0]): Enquiry => {
  const enquiry = view(row);
  return enquiry.status === "SPAM" || enquiry.status === "BLOCKED"
    ? { ...enquiry, status: "CLOSED" }
    : enquiry;
};

@Injectable()
export class EnquiryService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    private readonly local: LocalEmailService,
  ) {}

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    try {
      const user = await this.user(actor);
      const meta = { requestId };
      if (command.kind === "inbox")
        return { data: await this.inbox(user), meta };
      if (command.kind === "act")
        return { data: view(await this.act(user, command)), meta };
      if (command.kind === "favourites")
        return { data: await this.favourites(user), meta };
      if (command.kind === "save" || command.kind === "unsave")
        return { data: await this.setFavourite(user, command), meta };
      if (command.kind === "list") return { data: await this.sent(user), meta };
      const listingId = command.id;
      const email = await verifiedEmail(this.db, {
        authIssuer: actor.issuer,
        authProviderId: actor.subject,
      });
      if (!email)
        throw new HttpException("A verified email address is required.", 403);
      const created = await this.create(user, email, command).catch(
        async (error: unknown) => {
          if (error instanceof HttpException && error.getStatus() === 409)
            await this.retryNotice(user, listingId, requestId);
          throw error;
        },
      );
      return {
        data: buyerView(await this.notifySeller(created, requestId)),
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

  private async sent(buyerUserId: string): Promise<Enquiry[]> {
    const rows = await this.db.enquiry.findMany({
      where: { buyerUserId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { ...select, message: true },
    });
    const open = await this.db.listing.findMany({
      where: {
        id: { in: rows.map((row) => row.listingId) },
        ...this.visibleListing(),
      },
      select: { id: true, slug: true },
    });
    const slugs = new Map(open.map(({ id, slug }) => [id, slug]));
    return rows.map(({ message, ...row }) => ({
      ...buyerView(row),
      message,
      listingSlug: slugs.get(row.listingId) ?? null,
    }));
  }

  private async inbox(sellerUserId: string): Promise<SellerEnquiry[]> {
    // Open and closed are capped separately, so closed history cannot bury a lead.
    const page = (statuses: readonly Enquiry["status"][]) =>
      this.db.enquiry.findMany({
        where: {
          sellerUserId,
          status: { in: [...statuses] },
          // A dealer's leads end with the job, or with the dealer's approval.
          listing: sellingEntityVisible(true),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          ...select,
          message: true,
          contactPhone: true,
          contactEmail: true,
          listing: { select: { variant: vehicleSelect } },
        },
      });
    const rows = (await Promise.all([page(OPEN), page(["CLOSED"])])).flat();
    return rows.map(
      ({ contactPhone, contactEmail, message, listing, ...row }) => {
        const hidden = row.status === "CLOSED";
        return {
          ...view(row),
          vehicle: vehicleLabel(listing.variant),
          message,
          email: hidden ? null : contactEmail,
          phone: hidden ? null : contactPhone,
        };
      },
    );
  }

  private act(
    sellerUserId: string,
    command: Extract<Command, { kind: "act" }>,
  ) {
    const id = command.id.toLowerCase();
    const { to, from } = transitions[command.action];
    return this.db.$transaction(async (tx) => {
      const found = await tx.enquiry.findFirst({
        where: {
          id,
          sellerUserId,
          // A former dealer member cannot work the dealer's leads.
          listing: sellingEntityVisible(true),
        },
        select: { buyerUserId: true },
      });
      // Someone else's enquiry is indistinguishable from a missing one.
      if (!found) throw new HttpException("Enquiry not found", 404);
      if (command.action === "BLOCK")
        // Same lock as create, so a new enquiry cannot slip in beside the block.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiry:${found.buyerUserId}`}, 0))`;
      const { count } = await tx.enquiry.updateMany({
        where: { id, sellerUserId, status: { in: [...from] } },
        data: { status: to },
      });
      if (!count)
        throw new HttpException(
          "This enquiry has already changed. Reload your inbox.",
          409,
        );
      if (command.action === "BLOCK")
        await tx.enquiry.updateMany({
          where: {
            sellerUserId,
            buyerUserId: found.buyerUserId,
            status: { in: [...OPEN, "CLOSED"] },
            listing: sellingEntityVisible(true),
          },
          data: { status: "BLOCKED" },
        });
      return tx.enquiry.findUniqueOrThrow({ where: { id }, select });
    });
  }

  private get published() {
    return {
      status: "PUBLISHED" as const,
      ...(this.config.NODE_ENV === "production" ? { isDemo: false } : {}),
    };
  }

  private visibleListing() {
    const published = this.published;
    return {
      ...published,
      ...sellingEntityVisible(this.config.NODE_ENV !== "production"),
      seller: { status: "ACTIVE" as const, roles: { some: activeGrant() } },
      variant: { ...published, model: { ...published, brand: published } },
    };
  }

  private async favourites(userId: string): Promise<Favourite[]> {
    const rows = await this.db.favourite.findMany({
      where: { userId, listing: this.visibleListing() },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        listing: {
          select: {
            id: true,
            slug: true,
            year: true,
            city: true,
            askingPricePaise: true,
            variant: vehicleSelect,
          },
        },
      },
    });
    return rows.map(({ listing }) => ({
      listingId: listing.id,
      slug: listing.slug,
      vehicle: vehicleLabel(listing.variant),
      year: listing.year!,
      city: listing.city!,
      askingPricePaise: listing.askingPricePaise!.toString(),
    }));
  }

  private async setFavourite(
    userId: string,
    command: { kind: "save" | "unsave"; id: string },
  ) {
    const listingId = command.id.toLowerCase();
    if (command.kind === "unsave") {
      await this.db.favourite.deleteMany({ where: { userId, listingId } });
      return { saved: false };
    }
    const visible = await this.db.listing.count({
      where: { id: listingId, ...this.visibleListing() },
    });
    if (!visible) throw new HttpException("Listing not found", 404);
    await this.db.favourite.createMany({
      data: [{ userId, listingId }],
      skipDuplicates: true,
    });
    return { saved: true };
  }

  private async user(actor: AuthenticatedActor) {
    const user = await this.db.user.findFirst({
      where: {
        authIssuer: actor.issuer,
        authProviderId: actor.subject,
        status: "ACTIVE",
        roles: { some: activeGrant() },
      },
      select: { id: true },
    });
    if (!user) throw new HttpException("Active user permission required", 403);
    return user.id;
  }

  private create(
    buyerUserId: string,
    buyerEmail: string,
    command: Extract<Command, { kind: "create" }>,
  ) {
    const id = command.id.toLowerCase();
    return this.db.$transaction(async (tx) => {
      // Serialises one buyer's requests, so parallel requests cannot pass the count together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiry:${buyerUserId}`}, 0))`;
      // Holds the listing in its current state until the enquiry is stored.
      await tx.$queryRaw`SELECT id FROM listings WHERE id = ${id}::uuid FOR SHARE`;
      const listing = await tx.listing.findFirst({
        where: { id, ...this.visibleListing() },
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
            { sellerUserId: listing.sellerUserId, status: "SPAM" },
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
      const capDaily = async (
        party: { buyerUserId: string } | { sellerUserId: string },
        limit: number,
        message: string,
      ) => {
        const lastDay = {
          ...party,
          createdAt: { gt: new Date(Date.now() - DAY_MS) },
        };
        if ((await tx.enquiry.count({ where: lastDay })) < limit) return;
        // A slot frees when the limit-th newest leaves the window.
        const oldest = await tx.enquiry.findFirst({
          where: lastDay,
          orderBy: { createdAt: "desc" },
          skip: limit - 1,
          select: { createdAt: true },
        });
        const waitMs = (oldest?.createdAt.getTime() ?? 0) + DAY_MS - Date.now();
        throw new RetryLaterException(
          message,
          Math.max(1, Math.ceil(waitMs / 1000)),
        );
      };
      await capDaily(
        { buyerUserId },
        DAILY_LIMIT,
        "You have reached today's enquiry limit. Try again tomorrow.",
      );
      // Different buyers do not share the lock above. Always buyer, then seller.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiry-seller:${listing.sellerUserId}`}, 0))`;
      await capDaily(
        { sellerUserId: listing.sellerUserId },
        SELLER_DAILY_LIMIT,
        "This seller cannot receive more enquiries today. Try again tomorrow.",
      );
      return tx.enquiry.create({
        data: {
          listingId: id,
          buyerUserId,
          sellerUserId: listing.sellerUserId,
          message: command.message,
          contactEmail: buyerEmail,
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
    // Without a capture inbox the worker sends the notice (EMAIL_NOTICES_ENABLED).
    if (!notify) return row;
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
