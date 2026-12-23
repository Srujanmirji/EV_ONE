import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createLocalEmailSpike,
  LOCAL_EMAIL_AUTH_PATH,
  EVONE_EMAIL_SPIKE_ISSUER,
} from "../src/identity/local-email-spike.js";
import { AuthorizationService } from "../src/identity/authorization.service.js";
import { ListingService } from "../src/marketplace/listing.service.js";
import { CatalogueEditorService } from "../src/catalogue/catalogue-editor.service.js";
import { db } from "./support.js";

const origin = "http://127.0.0.1:3000";
const emails = new Set<string>();

function setup() {
  const email = `${randomUUID()}@example.test`;
  emails.add(email);
  const received: string[] = [];
  const { handle, actor } = createLocalEmailSpike({
    db,
    secret: randomBytes(32).toString("base64url"),
    capture: (message) => {
      expect(message.email).toBe(email);
      received.push(message.otp);
    },
  });

  const request = (
    path: string,
    body?: object,
    cookie?: string,
    requestOrigin = origin,
  ) =>
    handle(
      new Request(`${origin}${LOCAL_EMAIL_AUTH_PATH}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          origin: requestOrigin,
          ...(cookie ? { cookie } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: JSON.stringify(body),
      }),
    );

  const send = () =>
    request("/email-otp/send-verification-otp", { email, type: "sign-in" });
  const signIn = (otp: string) => request("/sign-in/email-otp", { email, otp });
  const session = (cookie: string) =>
    request("/get-session", undefined, cookie);
  return { email, send, signIn, session, request, received, actor };
}

// Better Auth shares its in-process rate-limit store across instances.
const started = Date.now();
let rateWindow = 0;
beforeEach(() => {
  vi.setSystemTime(started + 61_000 * rateWindow++);
});

afterEach(async () => {
  vi.useRealTimers();
  for (const email of emails) {
    await db.authSpikeUser.deleteMany({ where: { email } });
    await db.authSpikeVerification.deleteMany({
      where: { identifier: { endsWith: email } },
    });
  }
  emails.clear();
});
afterAll(() => db.$disconnect());

it("issues a single database-backed session from concurrent submissions, then revokes it", async () => {
  const { email, send, signIn, session, request, received } = setup();
  const sent = await send();
  expect(sent.status).toBe(200);
  expect(await sent.json()).toEqual({ ok: true });
  expect(received).toHaveLength(1);
  const otp = received[0]!;
  const persisted = await db.authSpikeVerification.findFirstOrThrow({
    where: { identifier: { endsWith: email } },
  });
  expect(persisted.value.split(":")[0]).not.toBe(otp);

  const submissions = await Promise.all([signIn(otp), signIn(otp)]);
  const successful = submissions.filter((response) => response.ok);
  expect(successful).toHaveLength(1);
  const signedIn = successful[0]!;
  expect(await signedIn.json()).toEqual({ ok: true });
  expect(signedIn.headers.get("cache-control")).toBe("no-store");
  const sessionCookie = signedIn.headers
    .getSetCookie()
    .find((cookie) =>
      cookie.startsWith("__Secure-evone-email-spike.session_token="),
    )!;
  expect(sessionCookie).toMatch(/; HttpOnly/i);
  expect(sessionCookie).toMatch(/; Secure/i);
  expect(sessionCookie).toMatch(/; SameSite=Lax/i);
  const cookie = sessionCookie.split(";")[0]!;
  const user = await db.authSpikeUser.findUniqueOrThrow({ where: { email } });
  expect(await db.authSpikeSession.count({ where: { userId: user.id } })).toBe(
    1,
  );
  expect(await (await session(cookie)).json()).toEqual({
    authenticated: true,
    delivery: "capture",
  });

  const signedOut = await request("/sign-out", {}, cookie);
  expect(signedOut.status).toBe(200);
  expect(
    signedOut.headers.getSetCookie().some((value) => /Max-Age=0/.test(value)),
  ).toBe(true);
  expect(await db.authSpikeSession.count({ where: { userId: user.id } })).toBe(
    0,
  );
  expect(await (await session(cookie)).json()).toEqual({
    authenticated: false,
    delivery: "capture",
  });
});

it("rejects an expired email code before creating a user or session", async () => {
  const { email, send, signIn, received } = setup();
  expect((await send()).status).toBe(200);
  await db.authSpikeVerification.updateMany({
    where: { identifier: { endsWith: email } },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  expect((await signIn(received[0]!)).ok).toBe(false);
  expect(await db.authSpikeUser.findUnique({ where: { email } })).toBeNull();
});

it("invalidates a code after three incorrect attempts", async () => {
  const { email, send, signIn, received } = setup();
  expect((await send()).status).toBe(200);
  const otp = received[0]!;
  const incorrect = otp === "000000" ? "111111" : "000000";
  for (let attempt = 0; attempt < 3; attempt++) {
    expect((await signIn(incorrect)).ok).toBe(false);
  }
  // Clear the request-rate window while leaving the code within its lifetime.
  vi.setSystemTime(started + 61_000 * rateWindow++);
  const rejected = await signIn(otp);
  expect(rejected.status).toBe(403);
  expect(await db.authSpikeUser.findUnique({ where: { email } })).toBeNull();
});

it("limits resend frequency within a single local instance", async () => {
  const { send, received } = setup();
  for (let attempt = 0; attempt < 3; attempt++) {
    expect((await send()).status).toBe(200);
  }
  const limited = await send();
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBeTruthy();
  expect(received).toHaveLength(3);
});

it("rejects non-test addresses, cross-origin writes and unapproved endpoints", async () => {
  const { email, request, received } = setup();
  const sendPath = "/email-otp/send-verification-otp";
  expect(
    (
      await request(sendPath, {
        email: "external@example.com",
        type: "sign-in",
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await request(
        sendPath,
        { email, type: "sign-in" },
        undefined,
        "https://example.com",
      )
    ).status,
  ).toBe(403);
  expect((await request("/sign-up/email", { email })).status).toBe(404);
  expect(received).toHaveLength(0);
});

it("rejects a session cookie after the database session expires", async () => {
  const { email, send, signIn, session, received } = setup();
  expect((await send()).status).toBe(200);
  const signedIn = await signIn(received[0]!);
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers
    .getSetCookie()
    .find((value) =>
      value.startsWith("__Secure-evone-email-spike.session_token="),
    )!
    .split(";")[0]!;
  await db.authSpikeSession.updateMany({
    where: { user: { email } },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  expect(await (await session(cookie)).json()).toEqual({
    authenticated: false,
    delivery: "capture",
  });
});

it("refuses initialization in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  try {
    expect(() =>
      createLocalEmailSpike({
        db,
        secret: randomBytes(32).toString("base64url"),
        capture: () => {},
      }),
    ).toThrow(/requires development or test/);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("maps a verified session into existing seller and admin authorization without granting a role", async () => {
  const { send, signIn, actor, received } = setup();
  expect((await send()).ok).toBe(true);
  const signedIn = await signIn(received[0]!);
  expect(signedIn.ok).toBe(true);
  const cookie = signedIn.headers
    .getSetCookie()
    .find((value) =>
      value.startsWith("__Secure-evone-email-spike.session_token="),
    )!
    .split(";")[0]!;
  const headers = new Headers({ cookie });
  const principal = await actor(headers);
  expect(principal?.issuer).toBe(EVONE_EMAIL_SPIKE_ISSUER);
  expect(await actor(new Headers())).toBeNull();
  const requestId = () => randomUUID();
  const listings = new ListingService(db, { NODE_ENV: "test" } as never);
  const catalogue = new CatalogueEditorService(db, {
    NODE_ENV: "test",
  } as never);
  const authorization = new AuthorizationService(db);
  const subject = principal!;
  await expect(
    listings.run(subject, requestId(), { kind: "list" }),
  ).rejects.toMatchObject({ status: 403 });
  const account = await db.user.create({
    data: {
      authIssuer: subject.issuer,
      authProviderId: subject.subject,
      status: "ACTIVE",
      roles: { create: { role: "USER", scopeType: "GLOBAL" } },
    },
  });
  expect(
    (await listings.run(subject, requestId(), { kind: "list" })).data,
  ).toMatchObject({ items: [] });
  await expect(
    catalogue.run(subject, requestId(), { kind: "list" }),
  ).rejects.toMatchObject({ status: 403 });
  expect(
    await authorization.check(subject, "account", account.id, requestId()),
  ).toBe(true);
  expect(
    await authorization.check(subject, "account", randomUUID(), requestId()),
  ).toBe(false);

  await db.roleAssignment.create({
    data: { userId: account.id, role: "ADMIN", scopeType: "GLOBAL" },
  });
  expect(
    (
      await catalogue.run(subject, requestId(), {
        kind: "list",
        cursor: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      })
    ).data,
  ).toMatchObject({ role: "ADMIN", items: [] });
  await db.user.update({
    where: { id: account.id },
    data: { status: "SUSPENDED" },
  });
  await expect(
    listings.run(subject, requestId(), { kind: "list" }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    catalogue.run(subject, requestId(), { kind: "list" }),
  ).rejects.toMatchObject({ status: 403 });
});
