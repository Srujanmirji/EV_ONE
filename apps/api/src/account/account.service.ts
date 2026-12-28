import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  ConsentRecord,
  DeletionRequest,
  MyProfile,
} from "@evone/contracts";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { EMAIL_AUTH_ISSUER } from "../identity/email-auth.js";
import { myLeads, withdrawConsent } from "../finance/leads.js";
import { reportError } from "../observability/telemetry.js";

export type AccountCommand =
  | { kind: "profile" }
  | { kind: "saveProfile"; displayName: string }
  | { kind: "consents" }
  | { kind: "withdraw"; id: string }
  | { kind: "financeLeads" }
  | { kind: "withdrawFinance"; id: string }
  | { kind: "export" }
  | { kind: "deletion" }
  | { kind: "requestDeletion" }
  | { kind: "cancelDeletion" };

const consentSelect = {
  id: true,
  status: true,
  consentVersion: true,
  consentedAt: true,
  consentRevokedAt: true,
  listing: {
    select: {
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

// A buyer must not learn that the seller blocked or reported them.
const buyerStatus = <S extends string>(status: S) =>
  status === "SPAM" || status === "BLOCKED" ? "CLOSED" : status;

function consentView(row: {
  id: string;
  status: ConsentRecord["status"];
  consentVersion: string;
  consentedAt: Date;
  consentRevokedAt: Date | null;
  listing: {
    variant: {
      name: string;
      model: { name: string; brand: { name: string } };
    } | null;
  };
}): ConsentRecord {
  const variant = row.listing.variant;
  return {
    id: row.id,
    vehicle: variant
      ? `${variant.model.brand.name} ${variant.model.name} ${variant.name}`
      : "Vehicle",
    consentVersion: row.consentVersion,
    consentedAt: row.consentedAt.toISOString(),
    withdrawnAt: row.consentRevokedAt?.toISOString() ?? null,
    status: buyerStatus(row.status),
  };
}

const deletionSelect = {
  id: true,
  status: true,
  requestedAt: true,
  resolvedAt: true,
} as const;

/**
 * A person's own data only: every query is keyed on the user id resolved from
 * the session. Data rights do not depend on a role grant or an ACTIVE status,
 * so a suspended or role-less account can still export, withdraw and ask.
 */
@Injectable()
export class AccountService {
  constructor(@Inject(DB_CLIENT) private readonly db: DbClient) {}

  async run(
    actor: AuthenticatedActor,
    requestId: string,
    command: AccountCommand,
  ) {
    try {
      const user = await this.db.user.findUnique({
        where: {
          authIssuer_authProviderId: {
            authIssuer: actor.issuer,
            authProviderId: actor.subject,
          },
        },
        select: { id: true },
      });
      if (!user) throw new HttpException("No EVONE account", 403);
      return {
        data: await this.execute(user.id, actor, requestId, command),
        meta: { requestId },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("account.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private execute(
    userId: string,
    actor: AuthenticatedActor,
    requestId: string,
    command: AccountCommand,
  ) {
    switch (command.kind) {
      case "profile":
        return this.profile(userId);
      case "saveProfile":
        return this.saveProfile(userId, command.displayName);
      case "consents":
        return this.consents(userId);
      case "withdraw":
        return this.withdraw(userId, command.id.toLowerCase());
      case "financeLeads":
        return myLeads(this.db, userId);
      case "withdrawFinance":
        return this.withdrawFinance(
          userId,
          command.id.toLowerCase(),
          requestId,
        );
      case "export":
        return this.export(userId, actor);
      case "deletion":
        return this.latestDeletion(userId);
      case "requestDeletion":
        return this.requestDeletion(userId);
      case "cancelDeletion":
        return this.cancelDeletion(userId);
    }
  }

  private async profile(userId: string): Promise<MyProfile> {
    const row = await this.db.profile.findUnique({
      where: { userId },
      select: { displayName: true },
    });
    return { displayName: row?.displayName ?? null };
  }

  private async saveProfile(userId: string, displayName: string) {
    if (!displayName) await this.db.profile.deleteMany({ where: { userId } });
    else
      await this.db.profile.upsert({
        where: { userId },
        create: { userId, displayName },
        update: { displayName },
      });
    return this.profile(userId);
  }

  private async consents(buyerUserId: string) {
    const rows = await this.db.enquiry.findMany({
      where: { buyerUserId },
      orderBy: { createdAt: "desc" },
      // ponytail: newest 200 on screen, the export has them all. Paginate if anyone gets there.
      take: 200,
      select: consentSelect,
    });
    return rows.map(consentView);
  }

  /** Closing the enquiry is what takes the buyer's email or phone out of the seller's and dealer's lists. */
  private async withdraw(buyerUserId: string, id: string) {
    const row = await this.db.$transaction(async (tx) => {
      const mine = { id, buyerUserId, consentRevokedAt: null };
      const data = { consentRevokedAt: new Date() };
      await tx.enquiry.updateMany({
        where: {
          ...mine,
          status: { in: ["NEW", "NOTIFIED", "ACKNOWLEDGED"] },
        },
        data: { ...data, status: "CLOSED" },
      });
      // Already closed, spam or blocked: record the withdrawal, keep the status.
      await tx.enquiry.updateMany({ where: mine, data });
      return tx.enquiry.findFirst({
        where: { id, buyerUserId },
        select: consentSelect,
      });
    });
    // Someone else's enquiry is indistinguishable from a missing one.
    if (!row) throw new HttpException("Enquiry not found", 404);
    return consentView(row);
  }

  private async withdrawFinance(userId: string, id: string, requestId: string) {
    return this.db.$transaction(async (tx) => {
      if (!(await withdrawConsent(tx, userId, id, requestId)))
        throw new HttpException("Consent not found", 404);
      return myLeads(tx, userId);
    });
  }

  private async latestDeletion(
    userId: string,
  ): Promise<DeletionRequest | null> {
    const row = await this.db.accountDeletionRequest.findFirst({
      where: { userId },
      orderBy: { requestedAt: "desc" },
      select: deletionSelect,
    });
    return (
      row && {
        ...row,
        requestedAt: row.requestedAt.toISOString(),
        resolvedAt: row.resolvedAt?.toISOString() ?? null,
      }
    );
  }

  /** Records the request. Nothing is deleted: see the admin runbook. */
  private async requestDeletion(userId: string) {
    // The partial unique index makes a repeat or a race a no-op.
    await this.db.accountDeletionRequest.createMany({
      data: [{ userId }],
      skipDuplicates: true,
    });
    return this.latestDeletion(userId);
  }

  private async cancelDeletion(userId: string) {
    await this.db.accountDeletionRequest.updateMany({
      where: { userId, status: { in: ["PENDING", "IN_PROGRESS"] } },
      data: { status: "CANCELLED", resolvedAt: new Date() },
    });
    return this.latestDeletion(userId);
  }

  // Every field is listed on purpose: a new column (a token, a reviewer's id,
  // another person's contact) must not reach the file by default.
  private async export(userId: string, actor: AuthenticatedActor) {
    const signIn =
      actor.issuer === EMAIL_AUTH_ISSUER
        ? await this.db.authUser.findUnique({
            where: { id: actor.subject },
            select: {
              email: true,
              name: true,
              sessions: {
                select: {
                  createdAt: true,
                  expiresAt: true,
                  ipAddress: true,
                  userAgent: true,
                },
              },
            },
          })
        : null;
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        publicId: true,
        status: true,
        profile: { select: { displayName: true } },
        createdAt: true,
        roles: {
          select: {
            role: true,
            scopeType: true,
            active: true,
            expiresAt: true,
            createdAt: true,
          },
        },
        dealerMemberships: {
          select: {
            role: true,
            active: true,
            createdAt: true,
            dealer: {
              select: {
                displayName: true,
                city: true,
                legalName: true,
                contactPhone: true,
                // The first member is the applicant, who supplied the phone.
                members: {
                  orderBy: { createdAt: "asc" },
                  take: 1,
                  select: { userId: true },
                },
              },
            },
          },
        },
        listings: {
          select: {
            id: true,
            slug: true,
            status: true,
            variantId: true,
            year: true,
            odometerKm: true,
            city: true,
            askingPricePaise: true,
            ownershipCount: true,
            conditionNotes: true,
            createdAt: true,
            publishedAt: true,
            media: {
              select: { mediaAssetId: true, position: true, alt: true },
            },
            reviews: {
              select: { decision: true, reason: true, createdAt: true },
            },
            history: {
              select: { fromStatus: true, toStatus: true, createdAt: true },
            },
            declarations: {
              where: { declaredById: userId },
              select: {
                listingVersion: true,
                declarationVersion: true,
                declaredAt: true,
              },
            },
            verifications: {
              select: {
                type: true,
                status: true,
                issuer: true,
                method: true,
                inspectedOn: true,
                expiresAt: true,
              },
            },
          },
        },
        mediaAssets: {
          select: {
            id: true,
            contentType: true,
            sizeBytes: true,
            status: true,
            createdAt: true,
          },
        },
        favourites: { select: { listingId: true, createdAt: true } },
        sentEnquiries: {
          select: {
            id: true,
            listingId: true,
            message: true,
            contactPhone: true,
            contactEmail: true,
            status: true,
            consentVersion: true,
            consentedAt: true,
            consentRevokedAt: true,
            createdAt: true,
          },
        },
        cartItems: {
          select: { productId: true, quantity: true, updatedAt: true },
        },
        orders: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            paidAt: true,
            cancelledAt: true,
            address: true,
            providerOrderId: true,
            providerPaymentId: true,
            subtotalPaise: true,
            shippingPaise: true,
            taxIncludedPaise: true,
            totalPaise: true,
            lines: {
              select: { name: true, quantity: true, unitPricePaise: true },
            },
            // Not the staff reason: it is their note, and may name others.
            refunds: {
              select: { status: true, amountPaise: true, createdAt: true },
            },
            // Every capture, so a second charge is not left out.
            payments: {
              select: {
                providerPaymentId: true,
                amountPaise: true,
                currency: true,
                kind: true,
                recordedAt: true,
              },
            },
          },
        },
        catalogueDrafts: {
          select: {
            id: true,
            kind: true,
            status: true,
            document: true,
            changeNote: true,
            reviewReason: true,
            createdAt: true,
          },
        },
        auditEvents: {
          select: {
            action: true,
            outcome: true,
            resourceId: true,
            createdAt: true,
          },
        },
        deletionRequests: { select: deletionSelect },
        chargerReports: {
          select: {
            provider: true,
            stationId: true,
            category: true,
            note: true,
            status: true,
            createdAt: true,
          },
        },
        // The person's own reports only, without who triaged them.
        listingReports: {
          select: {
            listingId: true,
            category: true,
            note: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });
    const articles = await this.db.article.findMany({
      where: { ownerId: userId },
      select: {
        id: true,
        slug: true,
        status: true,
        document: true,
        reviewReason: true,
        createdAt: true,
        publishedAt: true,
        correction: true,
        correctionStatus: true,
        correctionReason: true,
        correctionNote: true,
        correctedAt: true,
        correctedNote: true,
      },
    });
    const dealerInvites = await this.db.dealerInvite.findMany({
      where: { createdById: userId },
      select: { dealerId: true, role: true, createdAt: true, expiresAt: true },
    });
    const emailNotices = await this.sentNotices(userId);
    const financeLeads = await this.db.financeLead.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        purpose: true,
        contactName: true,
        contactPhone: true,
        city: true,
        vehicle: true,
        loanAmountPaise: true,
        tenureMonths: true,
        createdAt: true,
        erasedAt: true,
        consents: {
          select: {
            id: true,
            consentVersion: true,
            // The wording agreed to; the partner's name can change later.
            consentText: true,
            consentedAt: true,
            revokedAt: true,
            status: true,
            sentAt: true,
            partner: { select: { name: true } },
          },
        },
      },
    });
    const { publicId, status, createdAt } = user;
    return {
      exportedAt: new Date().toISOString(),
      account: {
        publicId,
        status,
        createdAt,
        email: signIn?.email ?? null,
        name: signIn?.name ?? null,
        displayName: user.profile?.displayName ?? null,
      },
      roles: user.roles,
      sessions: signIn?.sessions ?? [],
      dealerMemberships: user.dealerMemberships.map(
        ({ dealer: { contactPhone, members, ...dealer }, ...membership }) => ({
          ...membership,
          dealer:
            members[0]?.userId === userId
              ? { ...dealer, contactPhone }
              : dealer,
        }),
      ),
      dealerInvites,
      articles,
      emailNotices,
      listings: user.listings.map(({ askingPricePaise, ...listing }) => ({
        ...listing,
        askingPricePaise: askingPricePaise?.toString() ?? null,
      })),
      photos: user.mediaAssets,
      savedListings: user.favourites,
      enquiriesSent: user.sentEnquiries.map((enquiry) => ({
        ...enquiry,
        status: buyerStatus(enquiry.status),
      })),
      financeLeads: financeLeads.map(({ loanAmountPaise, ...lead }) => ({
        ...lead,
        loanAmountPaise: loanAmountPaise?.toString() ?? null,
      })),
      cartItems: user.cartItems,
      // Money as strings, so nothing is rounded.
      orders: user.orders.map(
        (order) =>
          JSON.parse(
            JSON.stringify(order, (_key, value: unknown) =>
              typeof value === "bigint" ? value.toString() : value,
            ),
          ) as Record<string, unknown>,
      ),
      catalogueDrafts: user.catalogueDrafts,
      activity: user.auditEvents,
      deletionRequests: user.deletionRequests,
      chargerReports: user.chargerReports,
      listingReports: user.listingReports,
      notIncluded: [
        "Enquiries buyers sent you: the message and contact details are the buyer's personal data.",
        "Photo files themselves: only their details are listed.",
        "Sign-in secrets and session tokens.",
        "Reports other people made about your listings.",
        "A dealer's contact phone, unless you are the owner who gave it when applying.",
        "Which staff were assigned to or opened your finance and insurance requests.",
        "Other people's content that you moderated or edited, and the decisions and reasons you recorded on it. Your activity list does include the ids of records you opened or decided on, which may belong to other people.",
      ],
    };
  }

  /** Emails EVONE sent this person: which kind and when, nothing else. */
  private async sentNotices(sellerUserId: string) {
    const ids = { select: { id: true } } as const;
    const enquiries = await this.db.enquiry.findMany({
      where: { sellerUserId },
      ...ids,
    });
    const reviews = await this.db.listingReview.findMany({
      where: { listing: { sellerUserId } },
      ...ids,
    });
    const orders = await this.db.order.findMany({
      where: { userId: sellerUserId },
      select: { id: true, refunds: ids },
    });
    return this.db.emailNotice.findMany({
      where: {
        sentAt: { not: null },
        OR: [
          { kind: "ENQUIRY", refId: { in: enquiries.map((row) => row.id) } },
          {
            kind: "LISTING_REVIEW",
            refId: { in: reviews.map((row) => row.id) },
          },
          {
            kind: { in: ["ORDER_PAID", "ORDER_CANCELLED"] },
            refId: { in: orders.map((row) => row.id) },
          },
          {
            kind: "ORDER_REFUND",
            refId: {
              in: orders.flatMap((row) => row.refunds.map((r) => r.id)),
            },
          },
        ],
      },
      select: { kind: true, sentAt: true },
    });
  }
}
