import { createPublicKey, randomUUID } from "node:crypto";
import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  InspectionPartnerRecord,
  VerificationRecord,
} from "@evone/contracts";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import { parseReport, verifiedIssuer } from "./inspection-report.js";

export type Command =
  | {
      kind: "list";
      status: "PENDING" | "APPROVED" | "REVOKED";
      cursor?: string;
    }
  | {
      kind: "submit";
      reportPayload: string;
      reportSignature: string;
      evidenceRef: string;
    }
  | { kind: "approve" | "revoke"; id: string }
  | { kind: "listing"; slug: string }
  | { kind: "partners" }
  | { kind: "register"; name: string; publicKey: string }
  | { kind: "partnerStatus"; id: string; status: "ACTIVE" | "SUSPENDED" };

const actions = {
  list: "VERIFICATION_READ",
  listing: "VERIFICATION_READ",
  submit: "VERIFICATION_SUBMIT",
  approve: "VERIFICATION_APPROVE",
  revoke: "VERIFICATION_REVOKE",
  partners: "PARTNER_READ",
  register: "PARTNER_REGISTER",
} as const;

const recordInclude = {
  partner: true,
  variant: { include: { model: { include: { brand: true } } } },
  listing: {
    select: {
      id: true,
      slug: true,
      status: true,
      publishedAt: true,
      sellerUserId: true,
      dealerId: true,
      variantId: true,
      year: true,
    },
  },
} as const;

const vehicleLabel = (variant: {
  name: string;
  model: { name: string; brand: { name: string } };
}) => `${variant.model.brand.name} ${variant.model.name} · ${variant.name}`;

type Row = NonNullable<Awaited<ReturnType<typeof findRecord>>>;
type Tx = Parameters<Parameters<DbClient["$transaction"]>[0]>[0];
const findRecord = (tx: Tx, id: string) =>
  tx.listingVerification.findUnique({
    where: { id },
    include: recordInclude,
  });

/** The same checks the public read applies: matching vehicle, live, signed. */
const signedAndCurrent = (row: Row) =>
  row.listing.status === "PUBLISHED" &&
  row.listing.variantId === row.variantId &&
  row.listing.year === row.year &&
  row.expiresAt > new Date() &&
  verifiedIssuer(row.listing, row) !== null;

function view(row: Row, userId: string): VerificationRecord {
  return {
    id: row.id,
    listingId: row.listingId,
    listingSlug: row.listing.slug,
    vehicle: vehicleLabel(row.variant),
    year: row.year,
    status: row.status,
    issuer: row.partner?.name ?? row.issuer,
    method: row.method,
    evidenceRef: row.evidenceRef,
    inspectedOn: row.inspectedOn.toISOString().slice(0, 10),
    expiresAt: row.expiresAt.toISOString(),
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    approverId: row.approverId,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    revokedById: row.revokedBy,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    badgeShowing: row.status === "APPROVED" && signedAndCurrent(row),
    canApprove:
      row.status === "PENDING" &&
      row.createdById !== null &&
      row.createdById !== userId &&
      signedAndCurrent(row),
  };
}

type Partner = Awaited<
  ReturnType<DbClient["inspectionPartner"]["findUniqueOrThrow"]>
>;
function partnerView(
  row: Partner,
  userId: string,
  isAdmin: boolean,
): InspectionPartnerRecord {
  return {
    id: row.id,
    name: row.name,
    publicKey: row.publicKey,
    status:
      row.status === "SUSPENDED" && !row.approvedAt ? "PENDING" : row.status,
    createdById: row.createdById,
    approvedById: row.approvedById,
    canActivate:
      isAdmin &&
      row.status !== "ACTIVE" &&
      row.createdById !== null &&
      row.createdById !== userId,
  };
}

function ed25519(publicKey: string) {
  try {
    return (
      createPublicKey({
        key: Buffer.from(publicKey, "base64"),
        format: "der",
        type: "spki",
      }).asymmetricKeyType === "ed25519"
    );
  } catch {
    return false;
  }
}

@Injectable()
export class VerificationAdminService {
  constructor(@Inject(DB_CLIENT) private readonly db: DbClient) {}

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    let resourceId = "id" in command ? command.id.toLowerCase() : null;
    let userId: string | null = null;
    const action =
      command.kind === "partnerStatus"
        ? command.status === "ACTIVE"
          ? ("PARTNER_ACTIVATE" as const)
          : ("PARTNER_SUSPEND" as const)
        : actions[command.kind];
    const event = (allowed: boolean) => ({
      data: {
        actorUserId: userId,
        scope: "ACCOUNT" as const,
        scopeId: userId ?? resourceId ?? requestId,
        resourceId,
        action,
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
        const allow = async <T>(data: T) => {
          await tx.auditEvent.create(event(true));
          return { data };
        };
        if (!user || user.status !== "ACTIVE" || !user.roles.length)
          return deny(403, "Active moderator permission required");
        const isAdmin = user.roles.some((grant) => grant.role === "ADMIN");
        if (
          !isAdmin &&
          (command.kind === "register" || command.kind === "partnerStatus")
        )
          return deny(403, "Active admin permission required");
        // The database guards read these to record who acted.
        await tx.$queryRaw`SELECT set_config('evone.actor_id',${user.id},true),set_config('evone.request_id',${requestId},true)`;
        // A dealer's member has a stake in its listings, as in moderation.
        const ownDealers = (
          await tx.dealerMember.findMany({
            where: { userId: user.id, active: true },
            select: { dealerId: true },
          })
        ).map((member) => member.dealerId);
        const conflicted = (listing: {
          sellerUserId: string;
          dealerId: string | null;
        }) =>
          listing.sellerUserId === user.id ||
          (listing.dealerId !== null && ownDealers.includes(listing.dealerId));

        switch (command.kind) {
          case "partners": {
            // shortcut: unpaged; partners are onboarded by contract, one at a time.
            const rows = await tx.inspectionPartner.findMany({
              orderBy: [{ name: "asc" }, { id: "asc" }],
              take: 100,
            });
            return allow({
              items: rows.map((row) => partnerView(row, user.id, isAdmin)),
            });
          }
          case "register": {
            if (!ed25519(command.publicKey))
              return deny(
                400,
                "The public key must be a base64 DER Ed25519 key",
              );
            resourceId = randomUUID();
            const row = await tx.inspectionPartner.create({
              data: {
                id: resourceId,
                name: command.name,
                publicKey: command.publicKey,
              },
            });
            return allow(partnerView(row, user.id, isAdmin));
          }
          case "partnerStatus": {
            await tx.$queryRaw`SELECT id FROM inspection_partners WHERE id=${resourceId}::uuid FOR UPDATE`;
            const row = await tx.inspectionPartner.findUnique({
              where: { id: resourceId! },
            });
            if (!row) return deny(404, "Partner not found");
            if (command.status === "ACTIVE" && row.createdById === user.id)
              return deny(409, "Another admin must activate this partner");
            if (command.status === "ACTIVE" && row.createdById === null)
              return deny(
                409,
                "This partner has no recorded creator. Register it again.",
              );
            const updated = await tx.inspectionPartner.update({
              where: { id: row.id },
              data: { status: command.status },
            });
            return allow(partnerView(updated, user.id, isAdmin));
          }
          case "listing": {
            const listing = await tx.listing.findUnique({
              where: { slug: command.slug },
              include: {
                variant: {
                  include: { model: { include: { brand: true } } },
                },
              },
            });
            if (
              !listing?.variant ||
              listing.year === null ||
              !listing.publishedAt ||
              listing.status !== "PUBLISHED" ||
              conflicted(listing)
            )
              return deny(404, "Published listing not found");
            resourceId = listing.id;
            return allow({
              listingId: listing.id,
              variantId: listing.variant.id,
              year: listing.year,
              publishedAt: listing.publishedAt.toISOString(),
              vehicle: vehicleLabel(listing.variant),
            });
          }
          case "list": {
            const rows = await tx.listingVerification.findMany({
              where: {
                status: command.status,
                listing: {
                  sellerUserId: { not: user.id },
                  // notIn alone would also drop listings that have no dealer.
                  OR: [{ dealerId: null }, { dealerId: { notIn: ownDealers } }],
                },
                ...(command.cursor
                  ? { id: { gt: command.cursor.toLowerCase() } }
                  : {}),
              },
              orderBy: { id: "asc" },
              take: 21,
              include: recordInclude,
            });
            return allow({
              items: rows.slice(0, 20).map((row) => view(row, user.id)),
              nextCursor: rows.length > 20 ? rows[19]!.id : null,
            });
          }
          case "submit": {
            const report = parseReport(command.reportPayload);
            if (!report)
              return deny(400, "The report is not in the expected format");
            const listing = await tx.listing.findUnique({
              where: { id: report.listingId },
            });
            if (!listing || conflicted(listing))
              return deny(404, "Published listing not found");
            const partner = await tx.inspectionPartner.findUnique({
              where: { id: report.partnerId },
            });
            const row = {
              variantId: report.variantId,
              year: report.year,
              method: report.method,
              inspectedOn: new Date(report.inspectedOn),
              expiresAt: new Date(report.expiresAt),
              reportPayload: command.reportPayload,
              reportSignature: command.reportSignature,
              partner,
            };
            if (
              listing.status !== "PUBLISHED" ||
              listing.variantId !== row.variantId ||
              listing.year !== row.year ||
              row.expiresAt <= new Date() ||
              !report.method.trim() ||
              report.method.length > 300 ||
              verifiedIssuer(listing, row) === null
            )
              return deny(
                409,
                "Refused: the report must be signed by an active partner for this publication of the listing, be unexpired and be valid for at most 366 days.",
              );
            resourceId = randomUUID();
            const { partner: signer, ...fields } = row;
            await tx.listingVerification.create({
              data: {
                ...fields,
                id: resourceId,
                listingId: listing.id,
                partnerId: signer!.id,
                type: "BATTERY_INSPECTED",
                issuer: signer!.name,
                evidenceRef: command.evidenceRef,
              },
            });
            return allow(view((await findRecord(tx, resourceId))!, user.id));
          }
          case "approve":
          case "revoke": {
            await tx.$queryRaw`SELECT id FROM listing_verifications WHERE id=${resourceId}::uuid FOR UPDATE`;
            const row = await findRecord(tx, resourceId!);
            if (!row || conflicted(row.listing))
              return deny(404, "Record not found");
            if (command.kind === "approve") {
              if (row.status !== "PENDING")
                return deny(409, "Only a pending record can be approved");
              if (row.createdById === user.id)
                return deny(409, "Someone else must approve your submission");
              if (!view(row, user.id).canApprove)
                return deny(
                  409,
                  "This record can no longer be approved. Revoke it and submit a new report.",
                );
            } else if (row.status === "REVOKED")
              return deny(409, "This record is already revoked");
            await tx.listingVerification.update({
              where: { id: row.id },
              data:
                command.kind === "approve"
                  ? { status: "APPROVED", approverId: user.id }
                  : { status: "REVOKED" },
            });
            return allow(view((await findRecord(tx, row.id))!, user.id));
          }
        }
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      return { data: result.data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("verification.admin_failed", { requestId });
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
          "Refused: this report was already used, another badge is approved for this listing, or the data changed. Reload.",
          409,
        );
      throw new ServiceUnavailableException();
    }
  }
}
