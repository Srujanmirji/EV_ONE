import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { httpsOrigin, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins/email-otp";
import { z } from "zod";

import { EVONE_EMAIL_SPIKE_ISSUER, provisionAccount } from "./accounts.js";
import type { AuthenticatedActor } from "./actor.js";

export { EVONE_EMAIL_SPIKE_ISSUER };
export const LOCAL_EMAIL_AUTH_PATH = "/api/evone-auth-spike";

/** Production caps on code emails, both over the same 15-minute window. */
const SEND_WINDOW_SECONDS = 900;
const SENDS_PER_IP = 10;
const SENDS_PER_EMAIL = 5;

export function createLocalEmailSpike({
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
    throw new Error("The local email auth spike requires development or test");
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
    user: { modelName: "authSpikeUser" },
    account: { modelName: "authSpikeAccount" },
    verification: { modelName: "authSpikeVerification" },
    session: {
      modelName: "authSpikeSession",
      expiresIn: 60 * 60,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: "evone-email-spike",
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
        ...(production ? { "/get-session": { window: 60, max: 120 } } : {}),
      },
    },
    // Endpoint hooks run after the per-IP limiter and before a code is made.
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (!production || context.path !== "/email-otp/send-verification-otp")
          return;
        const { email } = send.parse(context.body);
        if (await emailSendsExceeded(email))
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
      ? { issuer: EVONE_EMAIL_SPIKE_ISSUER, subject: session.user.id }
      : null;
  }

  // Per-address cap, so rotating IPs cannot flood one inbox or keep guessing.
  async function emailSendsExceeded(email: string) {
    const key = `email:${createHash("sha256").update(email).digest("hex")}`;
    const now = BigInt(Date.now());
    const expired = now - BigInt(SEND_WINDOW_SECONDS * 1000);
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO auth_rate_limits AS r (id, key, count, last_request)
      VALUES (${randomUUID()}, ${key}, 1, ${now})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN r.last_request <= ${expired} THEN 1 ELSE r.count + 1 END,
        last_request = CASE WHEN r.last_request <= ${expired} THEN ${now} ELSE r.last_request END
      RETURNING count`;
    return (rows[0]?.count ?? 1) > SENDS_PER_EMAIL;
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
    }

    const authRequest = new Request(`${origin}${path}`, {
      method: request.method,
      headers,
      body,
    });
    const attempt = { failed: false };
    const response = path.endsWith("/send-verification-otp")
      ? await deliveryAttempt.run(attempt, () => auth.handler(authRequest))
      : await auth.handler(authRequest);
    if (attempt.failed) return result(503, { ok: false });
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
