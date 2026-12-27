import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import {
  financeConsentText,
  type FinancePurpose,
  type InsuranceLeadRequest,
  type LoanLeadRequest,
} from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import { partnerAdapters } from "./dispatch.js";
import { ownLeadSelect, ownLeadView } from "./leads.js";

export type LeadSubmission =
  | ({ purpose: "LOAN" } & LoanLeadRequest)
  | ({ purpose: "INSURANCE" } & InsuranceLeadRequest);

@Injectable()
export class FinanceService {
  private readonly adapters: string[];

  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.adapters = Object.keys(partnerAdapters(config.NODE_ENV));
  }

  private offered(purpose: FinancePurpose) {
    return {
      status: "APPROVED" as const,
      adapter: { in: this.adapters },
      purposes: { has: purpose },
    };
  }

  async partners(purpose: FinancePurpose, requestId: string) {
    return this.safely(requestId, () =>
      this.db.financePartner.findMany({
        where: this.offered(purpose),
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    );
  }

  async submit(
    actor: AuthenticatedActor,
    requestId: string,
    input: LeadSubmission,
  ) {
    const partnerIds = input.consents.map((c) => c.partnerId.toLowerCase());
    return this.safely(requestId, () =>
      this.db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: {
            authIssuer_authProviderId: {
              authIssuer: actor.issuer,
              authProviderId: actor.subject,
            },
          },
          select: { id: true, status: true },
        });
        if (user?.status !== "ACTIVE")
          throw new HttpException("An active EVONE account is required", 403);
        // Serialises a double submit, so the duplicate check below holds.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR NO KEY UPDATE`;
        const deleting = await tx.accountDeletionRequest.count({
          where: {
            userId: user.id,
            status: { in: ["PENDING", "IN_PROGRESS", "COMPLETED"] },
          },
        });
        if (deleting)
          throw new HttpException(
            "Cancel your account deletion request before sending this",
            409,
          );
        const partners = await tx.financePartner.findMany({
          where: { id: { in: partnerIds }, ...this.offered(input.purpose) },
          select: { id: true, name: true },
        });
        if (partners.length !== partnerIds.length)
          throw new HttpException(
            "A chosen partner is not available. Reload and try again.",
            409,
          );
        const waiting = await tx.financeConsent.count({
          where: {
            partnerId: { in: partnerIds },
            purpose: input.purpose,
            status: "QUEUED",
            lead: { userId: user.id },
          },
        });
        if (waiting)
          throw new HttpException(
            "A request to this partner is already waiting. Withdraw it in your account to send a new one.",
            409,
          );
        const lead = await tx.financeLead.create({
          data: {
            userId: user.id,
            purpose: input.purpose,
            contactName: input.contactName,
            contactPhone: input.contactPhone,
            city: input.city,
            ...(input.purpose === "LOAN"
              ? {
                  loanAmountPaise: BigInt(input.loanAmountPaise),
                  tenureMonths: input.tenureMonths,
                }
              : { vehicle: input.vehicle }),
          },
          select: { id: true },
        });
        for (const { id: partnerId, name } of partners) {
          const consent = await tx.financeConsent.create({
            data: {
              leadId: lead.id,
              purpose: input.purpose,
              partnerId,
              consentVersion: input.consentVersion,
              consentText: financeConsentText(input.purpose, name),
            },
            select: { id: true },
          });
          await tx.financeEvent.create({
            data: {
              type: "CONSENT_GRANTED",
              leadId: lead.id,
              consentId: consent.id,
              actorUserId: user.id,
              requestId,
            },
          });
        }
        return ownLeadView(
          await tx.financeLead.findUniqueOrThrow({
            where: { id: lead.id },
            select: ownLeadSelect,
          }),
        );
      }),
    );
  }

  private async safely<T>(requestId: string, work: () => Promise<T>) {
    try {
      return { data: await work(), meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // No error detail: Prisma messages can quote the submitted values.
      reportError("finance.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
