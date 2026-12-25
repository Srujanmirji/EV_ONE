import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type { AdminFinanceLead } from "@evone/contracts";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { EMAIL_AUTH_ISSUER } from "../identity/email-auth.js";
import { reportError } from "../observability/telemetry.js";
import { leadSelect, leadView } from "./leads.js";

type Command =
  | { kind: "list"; cursor?: string }
  | { kind: "assign"; id: string; assigneeEmail: string | null };

const select = {
  ...leadSelect,
  assigneeId: true,
  contactName: true,
  contactPhone: true,
  city: true,
  vehicle: true,
  loanAmountPaise: true,
  tenureMonths: true,
  erasedAt: true,
} as const;
type Row = Prisma.FinanceLeadGetPayload<{ select: typeof select }>;

/** The one place that decides whether staff receive contact details. */
function view(row: Row, staffId: string): AdminFinanceLead {
  const mine = row.assigneeId === staffId;
  return {
    ...leadView(row),
    assignment: mine ? "YOU" : row.assigneeId ? "SOMEONE_ELSE" : "NONE",
    contact:
      mine && !row.erasedAt
        ? {
            name: row.contactName!,
            phone: row.contactPhone!,
            city: row.city!,
            vehicle: row.vehicle,
            loanAmountPaise:
              row.loanAmountPaise === null ? null : Number(row.loanAmountPaise),
            tenureMonths: row.tenureMonths,
          }
        : null,
  };
}

/** Checked on every request, so a revoked or suspended admin sees nothing. */
const isAdmin = async (tx: Prisma.TransactionClient, id: string) =>
  (await tx.user.count({
    where: {
      id,
      status: "ACTIVE",
      roles: {
        some: {
          role: "ADMIN",
          scopeType: "GLOBAL",
          scopeId: null,
          active: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      },
    },
  })) === 1;

/**
 * The staff queue. Any active admin sees which requests exist; only the admin a
 * request is assigned to sees who made it, and another admin must assign it.
 */
@Injectable()
export class AdminFinanceService {
  constructor(@Inject(DB_CLIENT) private readonly db: DbClient) {}

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    try {
      const result = await this.db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: {
            authIssuer_authProviderId: {
              authIssuer: actor.issuer,
              authProviderId: actor.subject,
            },
          },
          select: { id: true },
        });
        const leadId =
          command.kind === "assign" ? command.id.toLowerCase() : null;
        // Denials are returned, not thrown, so their event commits.
        const deny = async (status: number, message: string) => {
          await tx.financeEvent.create({
            data: {
              type: "ACCESS_DENIED",
              actorUserId: user?.id ?? null,
              requestId,
            },
          });
          return { error: { status, message } };
        };
        if (!user || !(await isAdmin(tx, user.id)))
          return deny(403, "Admin permission required");
        const recordReads = (rows: AdminFinanceLead[]) =>
          tx.financeEvent.createMany({
            data: rows
              .filter((row) => row.contact)
              .map((row) => ({
                type: "PII_READ" as const,
                leadId: row.id,
                actorUserId: user.id,
                requestId,
              })),
          });

        if (command.kind === "list") {
          const rows = await tx.financeLead.findMany({
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...(command.cursor
              ? { cursor: { id: command.cursor.toLowerCase() }, skip: 1 }
              : {}),
            take: 21,
            select,
          });
          const items = rows.slice(0, 20).map((row) => view(row, user.id));
          await recordReads(items);
          return {
            data: {
              items,
              nextCursor: rows.length > 20 ? items.at(-1)!.id : null,
            },
          };
        }

        const lead = await tx.financeLead.findUnique({
          where: { id: leadId! },
          select: { userId: true },
        });
        if (!lead) return deny(404, "Request not found");
        let assigneeId: string | null = null;
        if (command.assigneeEmail !== null) {
          const signIn = await tx.authUser.findUnique({
            where: { email: command.assigneeEmail.toLowerCase() },
            select: { id: true },
          });
          const assignee =
            signIn &&
            (await tx.user.findUnique({
              where: {
                authIssuer_authProviderId: {
                  authIssuer: EMAIL_AUTH_ISSUER,
                  authProviderId: signIn.id,
                },
              },
              select: { id: true },
            }));
          if (!assignee || !(await isAdmin(tx, assignee.id)))
            return deny(409, "No active admin signs in with that email");
          if (assignee.id === user.id)
            return deny(403, "Another admin must assign a request to you");
          if (assignee.id === lead.userId)
            return deny(403, "Nobody handles their own request");
          assigneeId = assignee.id;
        }
        const row = await tx.financeLead.update({
          where: { id: leadId! },
          data: { assigneeId },
          select,
        });
        await tx.financeEvent.create({
          data: {
            type: assigneeId ? "ASSIGNED" : "UNASSIGNED",
            leadId,
            assigneeId,
            actorUserId: user.id,
            requestId,
          },
        });
        const data = view(row, user.id);
        await recordReads([data]);
        return { data };
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      return { data: result.data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("finance.admin_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
