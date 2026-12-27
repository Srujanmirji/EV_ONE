import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  AdminDealerDecisionRequest,
  DealerApplicationRequest,
  DealerEnquiryAction,
  DealerInventoryItem,
  DealerRole,
  SellerEnquiry,
} from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import { dealerMembership } from "./dealer-access.js";

const INVITE_TTL_MS = 7 * 86_400_000;
const MAX_OPEN_INVITES = 20;
const MAX_PAGE = 50;
const OPEN = ["NEW", "NOTIFIED", "ACKNOWLEDGED"] as const;
/** Changes that are audited by name, with the id of what they changed. */
const AUDITED = {
  invite: "DEALER_INVITE_CREATE",
  revoke: "DEALER_INVITE_REVOKE",
  remove: "DEALER_MEMBER_REMOVE",
  "enquiry-act": "DEALER_LEAD_UPDATE",
} as const;

export type DealerCommand =
  | { kind: "mine" }
  | ({ kind: "apply" } & DealerApplicationRequest)
  | { kind: "accept"; code: string }
  | {
      kind: "inventory";
      dealerId: string;
      cursor?: string;
      status?: DealerInventoryItem["status"];
    }
  | {
      kind: "inventory-act";
      dealerId: string;
      listingId: string;
      version: number;
      action: "ARCHIVE" | "MARK_SOLD";
    }
  | { kind: "enquiries"; dealerId: string; cursor?: string; limit?: number }
  | {
      kind: "enquiry-act";
      dealerId: string;
      enquiryId: string;
      action: DealerEnquiryAction;
    }
  | { kind: "team"; dealerId: string }
  | { kind: "invite"; dealerId: string; role: DealerRole }
  | { kind: "revoke"; dealerId: string; inviteId: string }
  | { kind: "remove"; dealerId: string; memberId: string }
  | { kind: "admin-list"; cursor?: string; limit?: number }
  | {
      kind: "decide";
      dealerId: string;
      decision: AdminDealerDecisionRequest;
    };

type Tx = Parameters<Parameters<DbClient["$transaction"]>[0]>[0];

const hash = (code: string) => createHash("sha256").update(code).digest("hex");
const notFound = (what: string) => new HttpException(`${what} not found`, 404);
const conflict = (message: string) => new HttpException(message, 409);
/** India is UTC+05:30 all year. */
const indiaToday = () =>
  new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);

/** A list whose `data` stays a bare array, so its cursor travels in `meta`. */
class Paged<T> {
  constructor(
    readonly rows: T[],
    readonly nextCursor: string | null,
  ) {}
}
/**
 * Prisma's cursor is inclusive. Its row is dropped by id, not with `skip: 1`,
 * which loses the next row once the cursor row has left the filter. Read
 * `size + 2` rows: the cursor row and one to show that more follow.
 */
const startAt = (cursor?: string): { cursor?: { id: string } } =>
  cursor ? { cursor: { id: cursor.toLowerCase() } } : {};
function cut<T extends { id: string }>(
  rows: T[],
  size: number,
  cursor?: string,
) {
  const rest = rows.filter((row) => row.id !== cursor?.toLowerCase());
  return {
    items: rest.slice(0, size),
    nextCursor: rest.length > size ? rest[size - 1]!.id : null,
  };
}

const dealerSelect = {
  id: true,
  displayName: true,
  legalName: true,
  city: true,
  status: true,
  reviewReason: true,
  verifiedScope: true,
  verifiedAt: true,
  verifiedUntil: true,
} as const;
type DealerRow = {
  id: string;
  displayName: string;
  legalName: string | null;
  city: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  reviewReason: string | null;
  verifiedScope: string | null;
  verifiedAt: Date | null;
  verifiedUntil: Date | null;
};
const dealerView = (row: DealerRow) => ({
  dealerId: row.id,
  displayName: row.displayName,
  legalName: row.legalName,
  city: row.city,
  status: row.status,
  reviewReason: row.reviewReason,
  // No claim without a current, recorded check.
  verification:
    row.status === "APPROVED" &&
    row.verifiedScope &&
    row.verifiedAt &&
    row.verifiedUntil &&
    row.verifiedUntil > new Date()
      ? {
          scope: row.verifiedScope,
          verifiedOn: row.verifiedAt.toISOString().slice(0, 10),
          expiresAt: row.verifiedUntil.toISOString(),
        }
      : null,
});
const adminSelect = {
  ...dealerSelect,
  contactPhone: true,
  createdAt: true,
} as const;
const adminView = (
  row: DealerRow & { contactPhone: string | null; createdAt: Date },
) => ({
  ...dealerView(row),
  contactPhone: row.contactPhone,
  appliedAt: row.createdAt.toISOString(),
});

const vehicle = {
  select: {
    name: true,
    model: { select: { name: true, brand: { select: { name: true } } } },
  },
} as const;
type Vehicle = {
  name: string;
  model: { name: string; brand: { name: string } };
} | null;
const vehicleLabel = (v: Vehicle) =>
  v ? `${v.model.brand.name} ${v.model.name} ${v.name}` : null;

const itemSelect = {
  id: true,
  slug: true,
  status: true,
  version: true,
  year: true,
  city: true,
  askingPricePaise: true,
  updatedAt: true,
  sellerUserId: true,
  variant: vehicle,
  dealerMembership: { select: { active: true } },
} as const;
const itemView = (
  row: {
    id: string;
    slug: string;
    status: DealerInventoryItem["status"];
    version: number;
    year: number | null;
    city: string | null;
    askingPricePaise: bigint | null;
    updatedAt: Date;
    sellerUserId: string;
    variant: Vehicle;
    dealerMembership: { active: boolean } | null;
  },
  userId: string,
): DealerInventoryItem => ({
  listingId: row.id,
  slug: row.slug,
  vehicle: vehicleLabel(row.variant),
  status: row.status,
  version: row.version,
  year: row.year,
  city: row.city,
  askingPricePaise: row.askingPricePaise?.toString() ?? null,
  updatedAt: row.updatedAt.toISOString(),
  mine: row.sellerUserId === userId,
  sellerActive: row.dealerMembership?.active ?? false,
});

const leadSelect = {
  id: true,
  listingId: true,
  status: true,
  createdAt: true,
  message: true,
  contactPhone: true,
  contactEmail: true,
  listing: { select: { variant: vehicle } },
} as const;
const leadView = (row: {
  id: string;
  listingId: string;
  status: SellerEnquiry["status"];
  createdAt: Date;
  message: string;
  contactPhone: string | null;
  contactEmail: string | null;
  listing: { variant: Vehicle };
}): SellerEnquiry => ({
  id: row.id,
  listingId: row.listingId,
  vehicle: vehicleLabel(row.listing.variant) ?? "Vehicle",
  message: row.message,
  email: OPEN.some((status) => status === row.status) ? row.contactEmail : null,
  phone: OPEN.some((status) => status === row.status) ? row.contactPhone : null,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
});

/** /auth/access reads role grants: they exist only while the dealer is approved. */
async function setGrant(
  tx: Tx,
  userId: string,
  dealerId: string,
  role: DealerRole | null,
) {
  await tx.roleAssignment.updateMany({
    where: { userId, scopeType: "DEALER", scopeId: dealerId },
    data: { active: false },
  });
  if (!role) return;
  const grant = role === "OWNER" ? "DEALER_OWNER" : "DEALER_STAFF";
  const { count } = await tx.roleAssignment.updateMany({
    where: { userId, role: grant, scopeId: dealerId },
    data: { active: true, expiresAt: null },
  });
  if (!count)
    await tx.roleAssignment.create({
      data: { userId, role: grant, scopeType: "DEALER", scopeId: dealerId },
    });
}

@Injectable()
export class DealerService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async run(
    actor: AuthenticatedActor,
    requestId: string,
    command: DealerCommand,
  ) {
    const dealerId =
      "dealerId" in command ? command.dealerId.toLowerCase() : null;
    let userId: string | null = null;
    // A removed member is named by public ID: the actor's export holds this.
    let resourceId =
      command.kind === "revoke"
        ? command.inviteId.toLowerCase()
        : command.kind === "remove"
          ? command.memberId.toLowerCase()
          : command.kind === "enquiry-act"
            ? command.enquiryId.toLowerCase()
            : null;
    const audit = (allowed: boolean) => ({
      data: {
        actorUserId: userId,
        scope: dealerId ? ("DEALER" as const) : ("ACCOUNT" as const),
        scopeId: dealerId ?? userId ?? requestId,
        resourceId,
        action:
          command.kind in AUDITED
            ? AUDITED[command.kind as keyof typeof AUDITED]
            : ("ACCESS_CHECK" as const),
        outcome: allowed ? ("ALLOWED" as const) : ("DENIED" as const),
        requestId,
      },
    });
    try {
      const data = await this.db.$transaction(async (tx) => {
        const roles =
          command.kind === "admin-list" || command.kind === "decide"
            ? (["ADMIN"] as const)
            : (["USER", "ADMIN"] as const);
        const user = await tx.user.findFirst({
          where: {
            authIssuer: actor.issuer,
            authProviderId: actor.subject,
          },
          select: {
            id: true,
            status: true,
            roles: {
              where: {
                active: true,
                scopeType: "GLOBAL",
                scopeId: null,
                role: { in: [...roles] },
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
              select: { id: true },
            },
          },
        });
        userId = user?.id ?? null;
        if (!user || user.status !== "ACTIVE" || !user.roles.length)
          throw new HttpException("Active user permission required", 403);
        const result = await this.execute(tx, user.id, requestId, command);
        // A new invite has an id only once it exists.
        if (result && "inviteId" in result)
          resourceId = result.inviteId ?? null;
        await tx.auditEvent.create(audit(true));
        return result;
      });
      return data instanceof Paged
        ? { data: data.rows, meta: { requestId, nextCursor: data.nextCursor } }
        : { data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) {
        // The transaction rolled back, so denial evidence needs a fresh write.
        if (error.getStatus() === 403 || error.getStatus() === 404)
          await this.db.auditEvent.create(audit(false)).catch(() => {
            throw new ServiceUnavailableException();
          });
        throw error;
      }
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        ["P2002", "P2004", "P2010", "P2025", "P2034"].includes(
          String(error.code),
        )
      )
        throw conflict("This changed while you were working. Reload.");
      reportError("dealer.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private async execute(
    tx: Tx,
    userId: string,
    requestId: string,
    command: DealerCommand,
  ) {
    switch (command.kind) {
      case "mine":
        return this.mine(tx, userId);
      case "apply":
        return this.apply(tx, userId, command);
      case "accept":
        return this.accept(tx, userId, command.code);
      case "admin-list": {
        const size = command.limit ?? MAX_PAGE;
        // shortcut: if another admin decides the cursor dealer between two pages,
        // its position moves; key on (status, createdAt, id) if that matters.
        const rows = await tx.dealerOrg.findMany({
          // Enum order puts PENDING first.
          orderBy: [{ status: "asc" }, { createdAt: "desc" }, { id: "desc" }],
          ...startAt(command.cursor),
          take: size + 2,
          select: adminSelect,
        });
        const { items, nextCursor } = cut(rows, size, command.cursor);
        return new Paged(items.map(adminView), nextCursor);
      }
      case "decide":
        return this.decide(tx, userId, requestId, command);
    }
    const dealerId = command.dealerId.toLowerCase();
    const requireMember = async () => {
      const found = await dealerMembership(tx, userId, dealerId);
      // Unknown, foreign, unapproved and suspended dealers all look the same.
      if (!found)
        throw new HttpException("You do not have access to this dealer", 403);
      return found;
    };
    let member = await requireMember();
    // Writes lock the dealer, so suspension and removal cannot interleave.
    // Checked before too: a stranger must not be able to hold the lock.
    if (!["inventory", "enquiries", "team"].includes(command.kind)) {
      await tx.$queryRaw`SELECT id FROM dealer_orgs WHERE id = ${dealerId}::uuid FOR UPDATE`;
      member = await requireMember();
    }
    const ownerOnly = () => {
      if (member.role !== "OWNER")
        throw new HttpException("Only a dealer owner can do that", 403);
    };

    switch (command.kind) {
      case "inventory": {
        // Another dealer's row must not even set a position.
        const cursor = command.cursor?.toLowerCase();
        if (
          cursor &&
          !(await tx.listing.count({ where: { id: cursor, dealerId } }))
        )
          throw notFound("Listing");
        const rows = await tx.listing.findMany({
          where: {
            dealerId,
            ...(command.status ? { status: command.status } : {}),
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...startAt(command.cursor),
          take: 22,
          select: itemSelect,
        });
        const { items, nextCursor } = cut(rows, 20, command.cursor);
        return {
          items: items.map((row) => itemView(row, userId)),
          nextCursor,
        };
      }
      case "inventory-act": {
        const id = command.listingId.toLowerCase();
        await tx.$queryRaw`SELECT id FROM listings WHERE id = ${id}::uuid FOR UPDATE`;
        const row = await tx.listing.findFirst({
          where: { id, dealerId },
          select: { status: true, version: true },
        });
        if (!row) throw notFound("Listing");
        if (row.version !== command.version || row.status !== "PUBLISHED")
          throw conflict("This listing changed. Reload the inventory.");
        await tx.$queryRaw`SELECT set_config('evone.actor_id',${userId},true),set_config('evone.request_id',${requestId},true)`;
        // Buyers consented to talk about a vehicle that was for sale.
        if (command.action === "MARK_SOLD")
          await tx.enquiry.updateMany({
            where: { listingId: id, status: { in: [...OPEN] } },
            data: { status: "CLOSED" },
          });
        const updated = await tx.listing.update({
          where: { id, version: command.version },
          data: {
            status: command.action === "ARCHIVE" ? "ARCHIVED" : "SOLD",
            version: { increment: 1 },
          },
          select: itemSelect,
        });
        return itemView(updated, userId);
      }
      case "enquiries": {
        const size = command.limit ?? MAX_PAGE;
        // Scoped to the dealer, not the status: the cursor lead may have closed.
        const cursor = command.cursor?.toLowerCase();
        if (
          cursor &&
          !(await tx.enquiry.count({
            where: { id: cursor, listing: { dealerId } },
          }))
        )
          throw notFound("Enquiry");
        const find = (
          statuses: readonly SellerEnquiry["status"][],
          take: number,
          cursor?: string,
        ) =>
          tx.enquiry.findMany({
            where: { listing: { dealerId }, status: { in: [...statuses] } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...startAt(cursor),
            take,
            select: leadSelect,
          });
        const open = cut(
          await find(OPEN, size + 2, command.cursor),
          size,
          command.cursor,
        );
        // Only open leads are paged. Recent closed ones follow on the first page,
        // with their own cap, so closed history cannot bury a lead.
        const closed = command.cursor ? [] : await find(["CLOSED"], MAX_PAGE);
        return new Paged(
          [...open.items, ...closed].map(leadView),
          open.nextCursor,
        );
      }
      case "enquiry-act": {
        const id = command.enquiryId.toLowerCase();
        const where = { id, listing: { dealerId } };
        if (!(await tx.enquiry.count({ where }))) throw notFound("Enquiry");
        const { count } = await tx.enquiry.updateMany({
          where: {
            ...where,
            status: {
              in: command.action === "CLOSE" ? [...OPEN] : ["NEW", "NOTIFIED"],
            },
          },
          data: {
            status: command.action === "CLOSE" ? "CLOSED" : "ACKNOWLEDGED",
          },
        });
        if (!count)
          throw conflict("This enquiry has already changed. Reload the leads.");
        return leadView(
          await tx.enquiry.findUniqueOrThrow({
            where: { id },
            select: leadSelect,
          }),
        );
      }
      case "team": {
        const members = await tx.dealerMember.findMany({
          where: { dealerId, active: true },
          orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
          select: {
            userId: true,
            role: true,
            createdAt: true,
            user: { select: { publicId: true } },
          },
        });
        const invites =
          member.role === "OWNER"
            ? await tx.dealerInvite.findMany({
                where: { dealerId, ...openInvite() },
                orderBy: { createdAt: "asc" },
                select: { id: true, role: true, expiresAt: true },
              })
            : [];
        return {
          members: members.map((row) => ({
            memberId: row.user.publicId,
            role: row.role,
            you: row.userId === userId,
            joinedAt: row.createdAt.toISOString(),
          })),
          invites: invites.map((row) => ({
            inviteId: row.id,
            role: row.role,
            expiresAt: row.expiresAt.toISOString(),
          })),
        };
      }
      case "invite": {
        ownerOnly();
        if (
          (await tx.dealerInvite.count({
            where: { dealerId, ...openInvite() },
          })) >= MAX_OPEN_INVITES
        )
          throw conflict("Revoke an unused invite before creating another.");
        const code = randomBytes(24).toString("base64url");
        const row = await tx.dealerInvite.create({
          data: {
            id: randomUUID(),
            dealerId,
            role: command.role,
            codeHash: hash(code),
            createdById: userId,
            expiresAt: new Date(Date.now() + INVITE_TTL_MS),
          },
        });
        return {
          inviteId: row.id,
          code,
          role: row.role,
          expiresAt: row.expiresAt.toISOString(),
        };
      }
      case "revoke": {
        ownerOnly();
        const { count } = await tx.dealerInvite.updateMany({
          where: {
            id: command.inviteId.toLowerCase(),
            dealerId,
            ...openInvite(),
          },
          data: { revokedAt: new Date() },
        });
        if (!count) throw notFound("Invite");
        return { done: true as const };
      }
      case "remove": {
        ownerOnly();
        const target = await tx.dealerMember.findFirst({
          where: {
            dealerId,
            active: true,
            user: { publicId: command.memberId.toLowerCase() },
          },
          select: { userId: true, role: true },
        });
        if (!target) throw notFound("Member");
        if (
          target.role === "OWNER" &&
          (await tx.dealerMember.count({
            where: { dealerId, active: true, role: "OWNER" },
          })) < 2
        )
          throw conflict("A dealer needs at least one owner.");
        await tx.dealerMember.update({
          where: { dealerId_userId: { dealerId, userId: target.userId } },
          data: { active: false },
        });
        await setGrant(tx, target.userId, dealerId, null);
        await tx.dealerInvite.updateMany({
          where: { dealerId, createdById: target.userId, ...openInvite() },
          data: { revokedAt: new Date() },
        });
        return { done: true as const };
      }
    }
  }

  private async mine(tx: Tx, userId: string) {
    const rows = await tx.dealerMember.findMany({
      where: { userId, active: true },
      orderBy: { createdAt: "desc" },
      select: { role: true, dealer: { select: dealerSelect } },
    });
    return rows.map((row) => ({ ...dealerView(row.dealer), role: row.role }));
  }

  private async apply(
    tx: Tx,
    userId: string,
    command: DealerApplicationRequest,
  ) {
    // One waiting application per person, so the review queue cannot be flooded.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dealer-apply:${userId}`}, 0))`;
    if (
      await tx.dealerMember.count({
        where: { userId, active: true, dealer: { status: "PENDING" } },
      })
    )
      throw conflict("You already have an application waiting for review.");
    const dealer = await tx.dealerOrg.create({
      data: {
        legalName: command.legalName,
        displayName: command.displayName,
        city: command.city,
        contactPhone: command.contactPhone,
        // As for listings: only production writes real records.
        isDemo: this.config.NODE_ENV !== "production",
        members: { create: { userId, role: "OWNER" } },
      },
      select: dealerSelect,
    });
    return { ...dealerView(dealer), role: "OWNER" as const };
  }

  private async accept(tx: Tx, userId: string, code: string) {
    const invalid = () => notFound("Invite");
    // A used, revoked or expired code is refused without locking the dealer.
    const invite = await tx.dealerInvite.findFirst({
      where: { codeHash: hash(code), ...openInvite() },
      select: { id: true, dealerId: true, role: true },
    });
    if (!invite) throw invalid();
    const { dealerId, role } = invite;
    await tx.$queryRaw`SELECT id FROM dealer_orgs WHERE id = ${dealerId}::uuid FOR UPDATE`;
    const existing = await tx.dealerMember.findUnique({
      where: { dealerId_userId: { dealerId, userId } },
      select: { active: true },
    });
    if (existing?.active) throw conflict("You already belong to this dealer.");
    // Single use: only one request can stamp it.
    const { count } = await tx.dealerInvite.updateMany({
      where: {
        id: invite.id,
        ...openInvite(),
        dealer: { status: "APPROVED" },
      },
      data: { usedAt: new Date() },
    });
    if (!count) throw invalid();
    await tx.dealerMember.upsert({
      where: { dealerId_userId: { dealerId, userId } },
      create: { dealerId, userId, role },
      update: { active: true, role },
    });
    await setGrant(tx, userId, dealerId, role);
    const dealer = await tx.dealerOrg.findUniqueOrThrow({
      where: { id: dealerId },
      select: dealerSelect,
    });
    return { ...dealerView(dealer), role };
  }

  private async decide(
    tx: Tx,
    userId: string,
    requestId: string,
    command: Extract<DealerCommand, { kind: "decide" }>,
  ) {
    const id = command.dealerId.toLowerCase();
    const { decision } = command;
    await tx.$queryRaw`SELECT id FROM dealer_orgs WHERE id = ${id}::uuid FOR UPDATE`;
    const dealer = await tx.dealerOrg.findUnique({
      where: { id },
      select: {
        status: true,
        members: {
          where: { active: true },
          select: { userId: true, role: true },
        },
      },
    });
    if (!dealer) throw notFound("Dealer");
    if (dealer.members.some((member) => member.userId === userId))
      throw new HttpException("You cannot review your own dealership", 403);
    // APPROVE also reinstates a suspended dealer or renews a check.
    const from = {
      APPROVE: ["PENDING", "APPROVED", "SUSPENDED"],
      REJECT: ["PENDING"],
      SUSPEND: ["APPROVED"],
    }[decision.action];
    if (!from.includes(dealer.status))
      throw conflict("That decision no longer applies. Reload the list.");
    let record = {};
    if (decision.action === "APPROVE") {
      const verifiedAt = new Date(decision.verifiedOn);
      // Valid through the whole expiry date, India time.
      const verifiedUntil = new Date(`${decision.expiresOn}T23:59:59+05:30`);
      // Compare India dates: today is valid before the UTC date has turned.
      if (decision.verifiedOn > indiaToday() || verifiedUntil <= new Date())
        throw new HttpException(
          "The check date cannot be in the future and the expiry cannot be past.",
          400,
        );
      record = {
        verifiedScope: decision.verifiedScope,
        verifiedAt,
        verifiedUntil,
      };
    }
    const reason = decision.action === "APPROVE" ? null : decision.reason;
    await tx.dealerReview.create({
      data: {
        dealerId: id,
        reviewerId: userId,
        action: decision.action,
        reason,
        requestId,
        ...record,
      },
    });
    for (const member of dealer.members)
      await setGrant(
        tx,
        member.userId,
        id,
        decision.action === "APPROVE" ? member.role : null,
      );
    return adminView(
      await tx.dealerOrg.update({
        where: { id },
        data: {
          status: (
            {
              APPROVE: "APPROVED",
              REJECT: "REJECTED",
              SUSPEND: "SUSPENDED",
            } as const
          )[decision.action],
          reviewReason: reason,
          ...(decision.action === "APPROVE"
            ? { ...record, verifiedById: userId }
            : {}),
        },
        select: adminSelect,
      }),
    );
  }
}

function openInvite() {
  return { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } };
}
