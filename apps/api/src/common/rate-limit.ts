import { createHash } from "node:crypto";
import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Queue } from "bullmq";
import type { Request, Response } from "express";
import { reportError } from "../observability/telemetry.js";

interface Rule {
  by: "user" | "ip";
  limit: number;
  seconds: number;
}

const user = (limit: number, seconds: number): Rule => ({
  by: "user",
  limit,
  seconds,
});
const ip = (limit: number, seconds: number): Rule => ({
  by: "ip",
  limit,
  seconds,
});

// IP limits are deliberately about 20 times the user limits, for shared
// networks. They apply only when API_TRUSTED_PROXY_HOPS is set: without it
// req.ip is the web gateway, and one bucket would be shared by the whole site.
// User rules come first, so a limited user stops spending the shared IP budget.
export const RATE_LIMITS = {
  enquiry: [user(10, 600), ip(200, 600)],
  listing: [user(30, 3600), ip(600, 3600)],
  media: [user(100, 600), ip(2000, 600)],
  favourite: [user(60, 60), ip(1200, 60)],
  checkout: [user(30, 3600), ip(600, 3600)],
  ordersAdmin: [user(60, 60), ip(1200, 60)],
  // Tight on purpose: an accepted or refused quantity reveals stock below 10.
  cartSet: [user(20, 3600), user(100, 86400), ip(400, 3600)],
  cartRemove: [user(60, 600), ip(1200, 600)],
  // The export reads every table that holds the person's data.
  dataExport: [user(5, 3600), ip(100, 3600)],
  // Each request-and-cancel pair leaves a row behind.
  deletion: [user(10, 3600), ip(200, 3600)],
  // Each request shares contact details with a partner.
  financeLead: [user(5, 3600), ip(100, 3600)],
  financeAdmin: [user(60, 60), ip(1200, 60)],
  // The estimate and partner list need no session.
  financePublic: [ip(600, 600)],
  // Staff queue, reads included: every call writes an audit row.
  deletionAdmin: [user(60, 60), ip(1200, 60)],
  // Throws away a correction's unpublished text and writes an audit row.
  articleDiscard: [user(30, 3600), ip(600, 3600)],
  // Station error reports, and the staff queue that triages them.
  chargerReport: [user(5, 3600), user(20, 86400), ip(100, 3600)],
  chargerAdmin: [user(60, 60), ip(1200, 60)],
  // Reports about a listing, and the staff queue that triages them.
  listingReport: [user(5, 3600), user(20, 86400), ip(100, 3600)],
  listingReportAdmin: [user(60, 60), ip(1200, 60)],
  // Every other signed-in write and audited read, in one bucket per person.
  // The sell wizard saves after 750 ms of quiet, so typing can near 80 a minute.
  signedIn: [user(120, 60), ip(2400, 60)],
  // Every other staff route, reads included, in one bucket per person.
  staff: [user(60, 60), ip(1200, 60)],
  // Applying as a dealer, and trying an invite code.
  dealerJoin: [user(10, 3600), ip(200, 3600)],
  // No session. The web's charging pages pass the visitor's X-Forwarded-For on.
  chargingPublic: [ip(1200, 60)],
} satisfies Record<string, Rule[]>;

export type RateLimitName = keyof typeof RATE_LIMITS;

export interface RateLimitStore {
  /** Counts one request. Null means the store cannot answer. */
  hit(
    key: string,
    windowMs: number,
  ): Promise<{ count: number; ttlMs: number } | null>;
}

export interface RateLimitOptions {
  store: RateLimitStore;
  limits?: Record<RateLimitName, Rule[]>;
}

export const RATE_LIMIT = Symbol("RATE_LIMIT");
const POLICY = Symbol("RATE_LIMIT_POLICY");

// One script, so a counter can never be left behind without an expiry.
const SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;
const COMMAND = "evoneRateLimit";

/**
 * Fixed-window counters on the queue's Redis connection, which already fails
 * fast. ponytail: a window edge allows up to twice the limit; use a sliding
 * window if that ever matters.
 */
export function redisRateLimitStore(
  queue: Queue,
  prefix = "evone:rl:",
): RateLimitStore {
  let defined = false;
  let failing = false;
  return {
    async hit(key, windowMs) {
      const backend = queue.getBackend();
      // The queue's own error handler reports lost connections.
      if (backend.connection.status !== "ready") return null;
      try {
        const client = await backend.client;
        if (!defined) {
          client.defineCommand(COMMAND, { numberOfKeys: 1, lua: SCRIPT });
          defined = true;
        }
        const [count, ttlMs] = (await client.runCommand(COMMAND, [
          prefix + key,
          windowMs,
        ])) as [number, number];
        failing = false;
        return { count, ttlMs };
      } catch {
        // Once per outage, not once per request.
        if (!failing) reportError("rate_limit.unavailable");
        failing = true;
        return null;
      }
    },
  };
}

/**
 * Runs after the session guard. Fails open when the store cannot answer: a Redis
 * outage must not stop people using the site, and sign-in, permissions,
 * validation and the database's own enquiry cap still apply.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(RATE_LIMIT) private readonly options: RateLimitOptions | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.options) return true;
    const name = this.reflector.get<RateLimitName>(
      POLICY,
      context.getHandler(),
    );
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const actor = req.authenticatedActor;
    const who = {
      user: actor ? `${actor.issuer}\n${actor.subject}` : undefined,
      ip: req.app.get("trust proxy") ? req.ip : undefined,
    };
    for (const rule of (this.options.limits ?? RATE_LIMITS)[name]) {
      const id = who[rule.by];
      if (!id) continue;
      // Hashed so addresses and account ids are not readable in Redis.
      const digest = createHash("sha256").update(id).digest("base64url");
      const result = await this.options.store.hit(
        `${name}:${rule.by}:${rule.seconds}:${digest}`,
        rule.seconds * 1000,
      );
      if (!result) return true;
      if (result.count > rule.limit) {
        http
          .getResponse<Response>()
          .setHeader(
            "Retry-After",
            Math.max(1, Math.ceil(result.ttlMs / 1000)),
          );
        throw new HttpException(
          "Too many requests. Wait a little and try again.",
          429,
        );
      }
    }
    return true;
  }
}

export const RateLimit = (name: RateLimitName) =>
  applyDecorators(SetMetadata(POLICY, name), UseGuards(RateLimitGuard));
