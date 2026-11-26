import { AsyncLocalStorage } from "node:async_hooks";
import { LOCAL_EMAIL_ORIGIN as origin } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins/email-otp";
import { z } from "zod";

import type { AuthenticatedActor } from "./actor.js";

export const EVONE_EMAIL_SPIKE_ISSUER = "urn:evone:local-email-spike";
export const LOCAL_EMAIL_AUTH_PATH = "/api/evone-auth-spike";

export function createLocalEmailSpike({
  db,
  secret,
  capture,
  smtpRecipient,
}: {
  db: DbClient;
  secret: string;
  smtpRecipient?: string;
  capture: (message: { email: string; otp: string }) => void | Promise<void>;
}) {
  if (!["development", "test"].includes(process.env.NODE_ENV ?? "")) {
    throw new Error("The local email auth spike requires development or test");
  }

  const delivery = smtpRecipient ? "smtp" : "capture";
  const recipient = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email().max(254))
    .refine((email) =>
      smtpRecipient ? email === smtpRecipient : email.endsWith("@example.test"),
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
      storage: "memory",
      window: 60,
      max: 20,
      customRules: {
        "/email-otp/send-verification-otp": { window: 60, max: 3 },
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

  async function handle(request: Request): Promise<Response> {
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
      "x-evone-local-ip": "127.0.0.1",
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

  return { handle, actor };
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
