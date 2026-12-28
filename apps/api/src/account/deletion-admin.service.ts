import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Prisma, DbClient } from "@evone/db";
import type {
  AdminDeletionDecision,
  AdminDeletionRequest,
} from "@evone/contracts";
import { afterCursor } from "../common/page.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { EMAIL_AUTH_ISSUER } from "../identity/email-auth.js";
import { eraseAllLeads } from "../finance/leads.js";
import { reportError } from "../observability/telemetry.js";

type Command =
  | { kind: "list"; view: "open" | "closed"; cursor?: string }
  | ({ kind: "decide"; id: string } & AdminDeletionDecision);

const decisions = {
  IN_PROGRESS: { action: "DELETION_START", from: ["PENDING"] },
  COMPLETED: {
    action: "DELETION_COMPLETE",
    from: ["PENDING", "IN_PROGRESS"],
  },
  REJECTED: { action: "DELETION_REJECT", from: ["PENDING", "IN_PROGRESS"] },
} as const;

const select = {
  id: true,
  status: true,
  requestedAt: true,
  resolvedAt: true,
  resolutionNote: true,
  user: {
    select: {
      publicId: true,
      status: true,
      authIssuer: true,
      authProviderId: true,
    },
  },
} as const;
type Row = Prisma.AccountDeletionRequestGetPayload<{ select: typeof select }>;

/**
 * The deletion-request queue. It records who decided what. The one thing it
 * erases is finance request contact details, on completion; all other retention
 * periods and erasure still need legal input.
 */
@Injectable()
export class DeletionAdminService {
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
          include: {
            roles: {
              where: {
                active: true,
                scopeType: "GLOBAL",
                scopeId: null,
                role: "ADMIN",
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
          },
        });
        const resourceId =
          command.kind === "decide" ? command.id.toLowerCase() : null;
        // Denials are returned, not thrown, so their audit row commits.
        const audit = (allowed: boolean) =>
          tx.auditEvent.create({
            data: {
              actorUserId: user?.id ?? null,
              scope: "ACCOUNT",
              scopeId: user?.id ?? resourceId ?? requestId,
              resourceId,
              action:
                command.kind === "list"
                  ? "DELETION_READ"
                  : decisions[command.status].action,
              outcome: allowed ? "ALLOWED" : "DENIED",
              requestId,
            },
          });
        const deny = async (status: number, message: string) => {
          await audit(false);
          return { error: { status, message } };
        };
        if (!user || user.status !== "ACTIVE" || user.roles.length === 0)
          return deny(403, "Admin permission required");

        if (command.kind === "list") {
          const open = command.view === "open";
          const order = open ? "asc" : "desc";
          const rows = await tx.accountDeletionRequest.findMany({
            ...afterCursor<Prisma.AccountDeletionRequestWhereInput>(
              {
                status: {
                  in: open
                    ? ["PENDING", "IN_PROGRESS"]
                    : ["COMPLETED", "REJECTED", "CANCELLED"],
                },
              },
              command.cursor?.toLowerCase(),
            ),
            orderBy: [{ requestedAt: order }, { id: order }],
            take: 21,
            select,
          });
          const page = rows.slice(0, 20);
          const items = await this.views(tx, page);
          await audit(true);
          return {
            data: {
              items,
              nextCursor: rows.length > 20 ? page.at(-1)!.id : null,
            },
          };
        }

        const id = resourceId!;
        const row = await tx.accountDeletionRequest.findUnique({
          where: { id },
          select: { userId: true },
        });
        if (!row) return deny(404, "Deletion request not found");
        if (row.userId === user.id)
          return deny(403, "Another admin must handle your own request");
        const { from } = decisions[command.status];
        const { count } = await tx.accountDeletionRequest.updateMany({
          where: { id, status: { in: [...from] } },
          data: {
            status: command.status,
            resolvedAt: command.status === "IN_PROGRESS" ? null : new Date(),
            ...(command.reason ? { resolutionNote: command.reason } : {}),
          },
        });
        if (!count)
          return deny(409, "This request changed. Reload before continuing.");
        if (command.status === "COMPLETED")
          await eraseAllLeads(tx, row.userId, user.id, requestId);
        await audit(true);
        const [view] = await this.views(tx, [
          await tx.accountDeletionRequest.findUniqueOrThrow({
            where: { id },
            select,
          }),
        ]);
        return { data: view! };
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      return { data: result.data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("account.deletion_admin_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  private async views(
    tx: Prisma.TransactionClient,
    rows: Row[],
  ): Promise<AdminDeletionRequest[]> {
    const signIns = await tx.authUser.findMany({
      where: {
        id: {
          in: rows
            .filter((row) => row.user.authIssuer === EMAIL_AUTH_ISSUER)
            .map((row) => row.user.authProviderId),
        },
      },
      select: { id: true, email: true },
    });
    const emails = new Map(signIns.map((row) => [row.id, row.email]));
    return rows.map(({ user, requestedAt, resolvedAt, ...row }) => ({
      ...row,
      requestedAt: requestedAt.toISOString(),
      resolvedAt: resolvedAt?.toISOString() ?? null,
      accountId: user.publicId,
      accountStatus: user.status,
      email:
        user.authIssuer === EMAIL_AUTH_ISSUER
          ? (emails.get(user.authProviderId) ?? null)
          : null,
    }));
  }
}
