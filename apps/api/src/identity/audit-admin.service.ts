import {
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import type { AdminAuditQuery } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { DB_CLIENT } from "../database/database.token.js";
import { reportError } from "../observability/telemetry.js";
import type { AuthenticatedActor } from "./actor.js";

const PAGE_SIZE = 20;

// The contract accepts year 0000, which the database does not have. No row is
// that old, so year 1 gives the same answer.
const storable = (time?: string) => time?.replace(/^0000/, "0001");

/** The audit log, for admins only. Every read is itself audited. */
@Injectable()
export class AuditAdminService {
  constructor(@Inject(DB_CLIENT) private readonly db: DbClient) {}

  async list(
    actor: AuthenticatedActor,
    requestId: string,
    query: z.infer<typeof AdminAuditQuery>,
  ) {
    const { action, outcome, actorId, resourceId, from, to, cursor } = query;
    const limit = query.limit ?? PAGE_SIZE;
    let rows;
    try {
      rows = await this.db.$transaction(async (tx) => {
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
        const allowed = user?.status === "ACTIVE" && user.roles.length > 0;
        // Read before writing: this call's own row must not be on its page.
        const found = allowed
          ? await tx.auditEvent.findMany({
              where: {
                action,
                outcome,
                resourceId,
                actorUserId: actorId,
                createdAt: { gte: storable(from), lt: storable(to) },
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
              take: limit + 1,
              select: {
                id: true,
                createdAt: true,
                action: true,
                outcome: true,
                actorUserId: true,
                resourceId: true,
                requestId: true,
              },
            })
          : null;
        // A denial is returned, not thrown, so its audit row commits.
        await tx.auditEvent.create({
          data: {
            actorUserId: user?.id ?? null,
            scope: "ACCOUNT",
            scopeId: user?.id ?? requestId,
            action: "AUDIT_READ",
            outcome: allowed ? "ALLOWED" : "DENIED",
            requestId,
          },
        });
        return found;
      });
    } catch {
      reportError("audit.read_failed", { requestId });
      throw new ServiceUnavailableException();
    }
    if (!rows) throw new ForbiddenException("Admin permission required");
    const page = rows.slice(0, limit);
    return {
      data: {
        items: page.map(({ actorUserId, createdAt, ...row }) => ({
          ...row,
          createdAt: createdAt.toISOString(),
          actorId: actorUserId,
        })),
        nextCursor: rows.length > limit ? page.at(-1)!.id : null,
      },
      meta: { requestId },
    };
  }
}
