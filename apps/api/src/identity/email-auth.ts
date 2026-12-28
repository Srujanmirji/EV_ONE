import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { normalizeIP } from "@better-auth/core/utils/ip";
import { httpsOrigin, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins/email-otp";
import { z } from "zod";

import { reportError } from "../observability/telemetry.js";

import { EMAIL_AUTH_ISSUER, provisionAccount } from "./accounts.js";
import type { AuthenticatedActor } from "./actor.js";

export { EMAIL_AUTH_ISSUER };
export const LOCAL_EMAIL_AUTH_PATH = "/api/evone-auth";

/** Production caps on code emails, all over the same 15-minute window. */
const SEND_WINDOW_SECONDS = 900;
const SENDS_PER_IP = 10;
const SENDS_PER_EMAIL = 5;
// Also counts emails that failed to send, which the other caps give back.
const SEND_ATTEMPTS_PER_EMAIL = 10;
// Never given back, so one client cannot spend all of an address's attempts.
const SEND_ATTEMPTS_PER_EMAIL_AND_IP = 5;
// Below the address cap, so one client cannot use it up alone.
const SENDS_PER_EMAIL_AND_IP = 3;
/**
 * Production caps on wrong codes, over a day. Keep maintenance/cleanup.ts's
 * row lifetime longer than the longest window here.
 */
const GUESS_WINDOW_SECONDS = 86_400;
const WRONG_CODES_PER_EMAIL = 30;
const WRONG_CODES_PER_EMAIL_AND_IP = 10;

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
// One IPv6 user holds a whole /64, so that is one client, as in Better Auth.
const clientKey = (ip: string) => digest(normalizeIP(ip));

export function createEmailAuth({
  db,
  secret,
  capture,
  smtpRecipient,
  publicOrigin,
}: {
  db: DbClient;
  secret: string;
  smtpRecipient?: string;
  /** Set only for production sign-in; absent means loopback development. */
  publicOrigin?: string;
  capture: (message: { email: string; otp: string }) => void | Promise<void>;
}) {
  const production = publicOrigin !== undefined;
  if (production) {
    if (!httpsOrigin(publicOrigin))
      throw new Error("Production sign-in requires an HTTPS origin");
  } else if (!["development", "test"].includes(process.env.NODE_ENV ?? "")) {
    throw new Error("Local email sign-in requires development or test");
  }
  const origin = publicOrigin ?? LOCAL_EMAIL_ORIGIN;

  const delivery = production ? "email" : smtpRecipient ? "smtp" : "capture";
  const recipient = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email().max(254))
    .refine(
      (email) =>
        production ||
        (smtpRecipient
          ? email === smtpRecipient
          : email.endsWith("@example.test")),
    );
  const send = z.strictObject({ email: recipient, type: z.literal("sign-in") });
  const verify = z.strictObject({
    email: recipient,
    otp: z.string().regex(/^\d{6}$/),
  });

  const deliveryAttempt = new AsyncLocalStorage<{ failed: boolean }>();
  const auth = betterAuth({
    secret,
    baseURL: origin,
    basePath: LOCAL_EMAIL_AUTH_PATH,
    trustedOrigins: [origin],
    database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
    logger: { disabled: true },
    telemetry: { enabled: false },
    user: { modelName: "authUser" },
    account: { modelName: "authAccount" },
    verification: { modelName: "authVerification" },
    session: {
      modelName: "authSession",
      expiresIn: 60 * 60,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: "evone",
      useSecureCookies: true,
      ipAddress: { ipAddressHeaders: ["x-evone-local-ip"] },
    },
    rateLimit: {
      enabled: true,
      // Database rows survive restarts and are shared by every API instance.
      storage: production ? "database" : "memory",
      modelName: "authRateLimit",
      window: 60,
      max: 20,
      customRules: {
        "/email-otp/send-verification-otp": production
          ? { window: SEND_WINDOW_SECONDS, max: SENDS_PER_IP }
          : { window: 60, max: 3 },
        // Every signed-in page reads the session, so 20 a minute is too few.
        "/get-session": { window: 60, max: 120 },
      },
    },
    // Endpoint hooks run after the per-IP limiter and before a code is made.
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (!production || context.path !== "/email-otp/send-verification-otp")
          return;
        const { email } = send.parse(context.body);
        const ip = context.headers?.get("x-evone-local-ip") ?? "";
        // This client first: a refused client spends none of the address's cap.
        const keys = sendKeys(email, ip);
        if (
          (await hit(keys.pairAttempts, SEND_WINDOW_SECONDS)) >
            SEND_ATTEMPTS_PER_EMAIL_AND_IP ||
          (await hit(keys.pair, SEND_WINDOW_SECONDS)) >
            SENDS_PER_EMAIL_AND_IP ||
          (await hit(keys.attempts, SEND_WINDOW_SECONDS)) >
            SEND_ATTEMPTS_PER_EMAIL ||
          (await hit(keys.address, SEND_WINDOW_SECONDS)) > SENDS_PER_EMAIL
        )
          throw new APIError(
            "TOO_MANY_REQUESTS",
            {},
            { "retry-after": String(SEND_WINDOW_SECONDS) },
          );
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // Only a verified email code creates a session here. A failure
          // here fails the sign-in.
          before: async (session) => {
            await provisionAccount(db, session.userId);
          },
        },
      },
    },
    plugins: [
      emailOTP({
        expiresIn: 300,
        allowedAttempts: 3,
        storeOTP: "encrypted",
        async sendVerificationOTP({ email, otp }) {
          try {
            await capture({ email, otp });
          } catch (error) {
            // Better Auth acknowledges the OTP request even if delivery throws.
            const attempt = deliveryAttempt.getStore();
            if (attempt) attempt.failed = true;
            throw error;
          }
        },
      }),
    ],
  });

  async function actor(headers: Headers): Promise<AuthenticatedActor | null> {
    const session = await auth.api.getSession({ headers });
    return session?.user.emailVerified
      ? { issuer: EMAIL_AUTH_ISSUER, subject: session.user.id }
      : null;
  }

  function sendKeys(email: string, clientIp: string) {
    return {
      pair: `email-ip:${digest(email)}:${clientKey(clientIp)}`,
      attempts: `email-try:${digest(email)}`,
      pairAttempts: `email-ip-try:${digest(email)}:${clientKey(clientIp)}`,
      address: `email:${digest(email)}`,
    };
  }

  /** Counts in a fixed window shared through the database. */
  async function hit(key: string, windowSeconds: number) {
    const now = BigInt(Date.now());
    const expired = now - BigInt(windowSeconds * 1000);
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO auth_rate_limits AS r (id, key, count, last_request)
      VALUES (${randomUUID()}, ${key}, 1, ${now})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN r.last_request <= ${expired} THEN 1 ELSE r.count + 1 END,
        last_request = CASE WHEN r.last_request <= ${expired} THEN ${now} ELSE r.last_request END
      RETURNING count`;
    return rows[0]?.count ?? 1;
  }

  /**
   * Counts a guess before it is checked, so parallel requests cannot slip past;
   * the caller refunds it unless the code turns out to be wrong. The cap also
   * lets someone with three addresses lock another person out for a day.
   */
  async function guess(email: string, clientIp: string) {
    const pair = `wrong-ip:${digest(email)}:${clientKey(clientIp)}`;
    if ((await hit(pair, GUESS_WINDOW_SECONDS)) > WRONG_CODES_PER_EMAIL_AND_IP)
      return null;
    const address = `wrong:${digest(email)}`;
    const count = await hit(address, GUESS_WINDOW_SECONDS);
    if (count > WRONG_CODES_PER_EMAIL) return null;
    return {
      last: count === WRONG_CODES_PER_EMAIL,
      refund: () =>
        db.authRateLimit.updateMany({
          where: { key: { in: [pair, address] } },
          data: { count: { decrement: 1 } },
        }),
    };
  }

  async function handle(
    request: Request,
    clientIp = "127.0.0.1",
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (url.origin !== origin) return result(404, { ok: false });
    const isSession =
      request.method === "GET" &&
      path === `${LOCAL_EMAIL_AUTH_PATH}/get-session`;
    const isPost =
      request.method === "POST" &&
      [
        `${LOCAL_EMAIL_AUTH_PATH}/email-otp/send-verification-otp`,
        `${LOCAL_EMAIL_AUTH_PATH}/sign-in/email-otp`,
        `${LOCAL_EMAIL_AUTH_PATH}/sign-out`,
      ].includes(path);
    if (!isSession && !isPost) return result(404, { ok: false });
    if (isPost && request.headers.get("origin") !== origin)
      return result(403, { ok: false });
    const headers = new Headers({
      "x-evone-local-ip": clientIp,
      cookie: request.headers.get("cookie") ?? "",
    });
    let body: string | undefined;
    let guessedFor: string | undefined;
    let sentTo: string | undefined;
    if (isPost) {
      headers.set("origin", origin);
      headers.set("content-type", "application/json");
      const input: unknown = await request.json().catch(() => null);
      const schema = path.endsWith("/send-verification-otp")
        ? send
        : path.endsWith("/sign-in/email-otp")
          ? verify
          : z.strictObject({});
      const parsed = schema.safeParse(input);
      if (!parsed.success) return result(400, { ok: false });
      body = JSON.stringify(parsed.data);
      if (production && "otp" in parsed.data) guessedFor = parsed.data.email;
      else if (production && "email" in parsed.data) sentTo = parsed.data.email;
    }

    const authRequest = new Request(`${origin}${path}`, {
      method: request.method,
      headers,
      body,
    });
    const counted = guessedFor ? await guess(guessedFor, clientIp) : undefined;
    if (counted === null)
      return result(
        429,
        { ok: false },
        new Headers({ "retry-after": String(GUESS_WINDOW_SECONDS) }),
      );
    const attempt = { failed: false };
    const response = path.endsWith("/send-verification-otp")
      ? await deliveryAttempt.run(attempt, () => auth.handler(authRequest))
      : await auth.handler(authRequest);
    if (counted) {
      // Only a refused code counts: not success, a limiter or a server fault.
      const { status } = response;
      if (response.ok || status === 429 || status >= 500)
        await counted.refund();
      else if (counted.last) reportError("auth.code_guess_cap_reached");
    }
    if (attempt.failed) {
      // A code that never left does not use up the person's sends.
      if (sentTo) {
        const { pair, address } = sendKeys(sentTo, clientIp);
        await db.authRateLimit.updateMany({
          where: { key: { in: [pair, address] }, count: { gt: 0 } },
          data: { count: { decrement: 1 } },
        });
      }
      return result(503, { ok: false });
    }
    if (!response.ok)
      return result(response.status, { ok: false }, response.headers);
    if (isSession) {
      const session = z
        .object({ user: z.object({ emailVerified: z.boolean() }) })
        .nullable()
        .parse(await response.json());
      return result(
        200,
        { authenticated: session?.user.emailVerified === true, delivery },
        response.headers,
      );
    }
    return result(200, { ok: true }, response.headers);
  }

  return { handle, actor, origin };
}

function result(status: number, value: object, upstream?: Headers) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const cookie of upstream?.getSetCookie() ?? [])
    headers.append("set-cookie", cookie);
  const retryAfter =
    upstream?.get("retry-after") ?? upstream?.get("x-retry-after");
  if (retryAfter) headers.set("retry-after", retryAfter);
  return Response.json(value, { status, headers });
}
