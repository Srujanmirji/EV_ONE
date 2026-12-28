import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import {
  AUTH_CLIENT_IP_HEADER,
  AUTH_PROXY_SECRET_HEADER,
  EVONE_SESSION_COOKIE,
  LOCAL_EMAIL_API_PATH,
} from "@evone/contracts";
import { makeSignature } from "better-auth/crypto";
import { loadConfig } from "../src/config/env.js";
import { createApp } from "../src/create-app.js";
import {
  grantRole,
  provisionAccount,
  reactivateAccount,
  revokeRole,
  suspendAccount,
} from "../src/identity/accounts.js";
import {
  createEmailAuth,
  EMAIL_AUTH_ISSUER,
  LOCAL_EMAIL_AUTH_PATH,
} from "../src/identity/email-auth.js";
import {
  databaseUrl,
  db,
  model,
  publishedBrand,
  slug,
  startApi,
  variant,
} from "./support.js";
import { resendCodeDelivery } from "../src/identity/local-email-smtp.js";

import { verifiedEmail } from "../src/notices/verified-email.js";
const origin = "https://evone.example";
const key = randomBytes(32).toString("base64url");
const emails = new Set<string>();
const address = () => {
  const email = `${randomUUID()}@example.com`;
  emails.add(email);
  return email;
};
const clientIp = () => `10.${[...randomBytes(3)].join(".")}`;

afterAll(async () => {
  await db.authUser.deleteMany({ where: { email: { in: [...emails] } } });
  await db.authRateLimit.deleteMany();
  await db.$disconnect();
});

function setup() {
  const codes = new Map<string, string>();
  const auth = createEmailAuth({
    db,
    secret: key,
    publicOrigin: origin,
    capture: ({ email, otp }) => void codes.set(email, otp),
  });
  const call = (
    path: string,
    body?: object,
    options: { cookie?: string; from?: string; ip?: string } = {},
  ) =>
    auth.handle(
      new Request(`${origin}${LOCAL_EMAIL_AUTH_PATH}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          origin: options.from ?? origin,
          cookie: options.cookie ?? "",
          "content-type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      options.ip ?? clientIp(),
    );
  const send = (email: string, ip?: string) =>
    call(
      "/email-otp/send-verification-otp",
      { email, type: "sign-in" },
      ip ? { ip } : {},
    );
  const signIn = async (email: string) => {
    expect((await send(email)).status).toBe(200);
    const response = await call("/sign-in/email-otp", {
      email,
      otp: codes.get(email),
    });
    expect(response.status).toBe(200);
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${EVONE_SESSION_COOKIE}=`))!
      .split(";")[0]!;
    const identity = await db.authUser.findUniqueOrThrow({
      where: { email },
    });
    return { cookie, subject: identity.id };
  };
  return { auth, call, send, signIn };
}

const account = (subject: string) =>
  db.user.findUniqueOrThrow({
    where: {
      authIssuer_authProviderId: {
        authIssuer: EMAIL_AUTH_ISSUER,
        authProviderId: subject,
      },
    },
    include: { roles: true },
  });

it("creates an ACTIVE account once and never restores what an operator removed", async () => {
  const { signIn } = setup();
  const email = address();
  const { subject } = await signIn(email);
  const created = await account(subject);
  expect(created.status).toBe("ACTIVE");
  // Seller notices and the buyer's shared address use this account email.
  expect(await verifiedEmail(db, created)).toBe(email);
  expect(created.roles).toMatchObject([
    { role: "USER", scopeType: "GLOBAL", active: true },
  ]);

  await db.user.update({
    where: { id: created.id },
    data: { status: "SUSPENDED" },
  });
  await db.roleAssignment.deleteMany({ where: { userId: created.id } });
  await signIn(email);
  await provisionAccount(db, subject);
  expect(await account(subject)).toMatchObject({
    id: created.id,
    status: "SUSPENDED",
    roles: [],
  });
  await expect(grantRole(db, email, "ADMIN")).rejects.toThrow(/active/);
});

it("grants only operator roles, and only to a signed-in account", async () => {
  const { signIn } = setup();
  const email = address();
  const { subject } = await signIn(email);
  await grantRole(db, email.toUpperCase(), "MODERATOR");
  await db.roleAssignment.updateMany({
    where: { userId: (await account(subject)).id, role: "MODERATOR" },
    data: { active: false },
  });
  await grantRole(db, email, "MODERATOR");
  expect((await account(subject)).roles).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ role: "MODERATOR", active: true }),
    ]),
  );
  expect((await account(subject)).roles).toHaveLength(2);
  await expect(grantRole(db, address(), "EDITOR")).rejects.toThrow(/active/);
  await expect(grantRole(db, email, "USER" as never)).rejects.toThrow(
    /not grantable/,
  );
});

it("audits grants and revocations, and revokes without deleting", async () => {
  const { signIn } = setup();
  const email = address();
  const { subject } = await signIn(email);
  await expect(revokeRole(db, email, "EDITOR")).rejects.toThrow(/not hold/);
  await grantRole(db, email, "EDITOR");
  const { id } = await account(subject);
  await db.user.update({ where: { id }, data: { status: "SUSPENDED" } });
  await revokeRole(db, email.toUpperCase(), "EDITOR");
  await expect(revokeRole(db, email, "EDITOR")).rejects.toThrow(/not hold/);
  await expect(revokeRole(db, email, "USER" as never)).rejects.toThrow(
    /not revocable/,
  );
  await expect(revokeRole(db, address(), "EDITOR")).rejects.toThrow(
    /No account/,
  );
  const grant = await db.roleAssignment.findFirstOrThrow({
    where: { userId: id, role: "EDITOR" },
  });
  expect(grant.active).toBe(false);
  const audit = await db.auditEvent.findMany({
    where: { scopeId: id },
    orderBy: { createdAt: "asc" },
  });
  expect(audit).toMatchObject(
    ["ROLE_GRANT", "ROLE_REVOKE"].map((action) => ({
      action,
      actorUserId: null,
      scope: "ACCOUNT",
      resourceId: grant.id,
      outcome: "ALLOWED",
    })),
  );
  expect(audit).toHaveLength(2);
});

/** A demo listing taken through the real submit and approval triggers. */
async function publishListing(sellerUserId: string) {
  const brand = await publishedBrand({ isDemo: true });
  const { id: modelId } = await model(brand.id, { isDemo: true });
  const { id: variantId } = await variant(modelId, { isDemo: true });
  const { id: reviewerId } = await db.user.create({
    data: {
      authIssuer: "urn:evone:test",
      authProviderId: `reviewer_${randomUUID()}`,
      status: "ACTIVE",
      roles: { create: { role: "MODERATOR", scopeType: "GLOBAL" } },
    },
  });
  type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
  const as = <T>(
    actorId: string,
    work: (tx: Tx) => Promise<T>,
    requestId: string = randomUUID(),
  ) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('evone.actor_id',${actorId},true),set_config('evone.request_id',${requestId},true)`;
      return work(tx);
    });
  const { id: mediaAssetId } = await db.mediaAsset.create({
    data: {
      ownerId: sellerUserId,
      contentType: "image/webp",
      sizeBytes: 128,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300_000),
    },
  });
  const listing = await as(sellerUserId, async (tx) => {
    const row = await tx.listing.create({
      data: {
        sellerUserId,
        slug: slug("demo-listing"),
        variantId,
        year: 2024,
        odometerKm: 12_000,
        city: "DEMO City",
        askingPricePaise: 90_000_000n,
        ownershipCount: 1,
        conditionNotes: "DEMO synthetic condition notes.",
      },
    });
    await tx.listingMedia.create({
      data: {
        listingId: row.id,
        mediaAssetId,
        position: 0,
        alt: "DEMO synthetic front angle",
      },
    });
    return tx.listing.findUniqueOrThrow({ where: { id: row.id } });
  });
  const submitted = await as(sellerUserId, (tx) =>
    tx.listing.update({
      where: { id: listing.id },
      data: { status: "PENDING_REVIEW", version: listing.version + 1 },
    }),
  );
  // The review trigger wants the same request id as the transaction's.
  const requestId = randomUUID();
  await as(
    reviewerId,
    (tx) =>
      tx.listingReview.create({
        data: {
          listingId: listing.id,
          listingVersion: submitted.version,
          reviewerId,
          decision: "APPROVE",
          snapshot: {},
          requestId,
        },
      }),
    requestId,
  );
  return listing.slug;
}

it("suspends an account until an operator reactivates it, with one audit row each", async () => {
  const { signIn } = setup();
  const email = address();
  const first = await signIn(email);
  const { id } = await account(first.subject);
  const listingSlug = await publishListing(id);
  const api = await startApi("test");
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
    REDIS_URL: "redis://127.0.0.1:6379",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: origin,
    AUTH_SMTP_HOST: "smtp.example.com",
    AUTH_SMTP_PORT: "587",
    AUTH_SMTP_TLS: "starttls",
    AUTH_SMTP_FROM: "signin@example.com",
    AUTH_SMTP_USER: "synthetic",
    AUTH_SMTP_PASSWORD: "synthetic",
  };
  env["AUTH_SECRET"] = key;
  env["AUTH_PROXY_SECRET"] = randomBytes(32).toString("base64url");
  const app = await createApp({ db, config: loadConfig(env) });
  try {
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const access = async (cookie: string) =>
      (
        await fetch(`${base}/api/v1/auth/access/account/${id}`, {
          headers: { cookie, origin },
        })
      ).status;
    const listed = async () =>
      (await api.get(`/used-evs/${listingSlug}`)).status;
    expect(await access(first.cookie)).toBe(200);
    expect(await listed()).toBe(200);

    const dealer = await db.dealerOrg.create({
      data: { displayName: "DEMO Dealer", city: "DEMO City" },
    });
    const invite = await db.dealerInvite.create({
      data: {
        dealerId: dealer.id,
        createdById: id,
        role: "OWNER",
        codeHash: randomBytes(32).toString("hex"),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    expect(await suspendAccount(db, email.toUpperCase())).toEqual({
      userId: id,
      changed: true,
    });
    // A code they handed out must not let a second account in.
    expect(
      (await db.dealerInvite.findUniqueOrThrow({ where: { id: invite.id } }))
        .revokedAt,
    ).not.toBeNull();
    expect(await access(first.cookie)).toBe(401);
    expect(await listed()).toBe(404);

    const again = await signIn(email);
    expect((await account(first.subject)).status).toBe("SUSPENDED");
    expect(await access(again.cookie)).toBe(403);
    expect(await suspendAccount(db, email)).toEqual({
      userId: id,
      changed: false,
    });
    // Nothing changed, so the newer session is left alone.
    expect(await access(again.cookie)).toBe(403);

    expect(await reactivateAccount(db, email)).toEqual({
      userId: id,
      changed: true,
    });
    expect(await reactivateAccount(db, email)).toEqual({
      userId: id,
      changed: false,
    });
    expect(await access(again.cookie)).toBe(200);
    expect(await access(first.cookie)).toBe(401);
    expect(await listed()).toBe(200);

    expect(
      await db.auditEvent.findMany({
        where: {
          scopeId: id,
          action: { in: ["ACCOUNT_SUSPEND", "ACCOUNT_REACTIVATE"] },
        },
        orderBy: { createdAt: "asc" },
        select: {
          action: true,
          actorUserId: true,
          scope: true,
          resourceId: true,
          outcome: true,
        },
      }),
    ).toEqual(
      ["ACCOUNT_SUSPEND", "ACCOUNT_REACTIVATE"].map((action) => ({
        action,
        actorUserId: null,
        scope: "ACCOUNT",
        resourceId: id,
        outcome: "ALLOWED",
      })),
    );
    for (const change of [suspendAccount, reactivateAccount])
      await expect(change(db, address())).rejects.toThrow(/No account/);
    // Leave no public demo listing behind for other suites.
    await suspendAccount(db, email);
  } finally {
    await app.close();
    await api.app.close();
  }
});

it("refuses another origin and ends expired or signed-out sessions", async () => {
  const { auth, call, signIn } = setup();
  const first = await signIn(address());
  const headers = (cookie: string) => new Headers({ cookie });
  expect(await auth.actor(headers(first.cookie))).not.toBeNull();
  expect(
    (
      await call(
        "/sign-out",
        {},
        {
          cookie: first.cookie,
          from: "http://127.0.0.1:3000",
        },
      )
    ).status,
  ).toBe(403);
  expect((await call("/sign-out", {}, { cookie: first.cookie })).status).toBe(
    200,
  );
  expect(await auth.actor(headers(first.cookie))).toBeNull();

  const second = await signIn(address());
  await db.authSession.updateMany({
    where: { userId: second.subject },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect(await auth.actor(headers(second.cookie))).toBeNull();
});

it("limits code emails per address and per client, shared through the database", async () => {
  const email = address();
  const statuses: number[] = [];
  // A new instance each time: nothing is remembered in process.
  for (let i = 0; i < 6; i++) statuses.push((await setup().send(email)).status);
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);

  const ip = clientIp();
  statuses.length = 0;
  for (let i = 0; i < 11; i++)
    statuses.push((await setup().send(address(), ip)).status);
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
  expect(statuses[10]).toBe(429);
  expect(await db.authRateLimit.count()).toBeGreaterThan(0);
});

it("does not let one client block another from requesting a code", async () => {
  const { send } = setup();
  const email = address();
  const attacker = clientIp();
  const statuses: number[] = [];
  for (let i = 0; i < 8; i++)
    statuses.push((await send(email, attacker)).status);
  expect(statuses).toContain(429);
  expect((await send(email, clientIp())).status).toBe(200);
});

const guess = (
  { call }: ReturnType<typeof setup>,
  email: string,
  ip?: string,
  otp = "000000",
) => call("/sign-in/email-otp", { email, otp }, ip ? { ip } : {});

it("caps wrong codes per address over a day, and logs it without the address", async () => {
  const api = setup();
  const email = address();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  for (let i = 0; i < 30; i++)
    expect((await guess(api, email)).status).not.toBe(429);
  expect((await guess(api, email)).status).toBe(429);
  const lines = logged.mock.calls.join("\n");
  logged.mockRestore();
  expect(lines.match(/auth\.code_guess_cap_reached/g)).toHaveLength(1);
  expect(lines).not.toContain(email);
  // Even a fresh, correct code is refused until the day is over.
  await expect(api.signIn(email)).rejects.toThrow(/429/);
});

it("does not let one client spend another's wrong-code allowance", async () => {
  const api = setup();
  const email = address();
  const attacker = clientIp();
  // Lift the short per-client limiter between guesses, as waiting would.
  const patient = () =>
    db.authRateLimit.deleteMany({ where: { key: { startsWith: attacker } } });
  for (let i = 0; i < 10; i++) {
    expect((await guess(api, email, attacker)).status).not.toBe(429);
    await patient();
  }
  expect((await guess(api, email, attacker)).status).toBe(429);
  // Correct codes are not counted, so a user can sign in repeatedly.
  for (let i = 0; i < 2; i++) await api.signIn(email);
});

it("serves production sessions only through the trusted web server and origin", async () => {
  const proxyKey = randomBytes(32).toString("base64url");
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
    REDIS_URL: "redis://127.0.0.1:6379",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: origin,
    AUTH_SMTP_HOST: "smtp.example.com",
    AUTH_SMTP_PORT: "587",
    AUTH_SMTP_TLS: "starttls",
    AUTH_SMTP_FROM: "signin@example.com",
    AUTH_SMTP_USER: "synthetic",
    AUTH_SMTP_PASSWORD: "synthetic",
  };
  env["AUTH_SECRET"] = key;
  env["AUTH_PROXY_SECRET"] = proxyKey;
  const app = await createApp({ db, config: loadConfig(env) });
  try {
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const get = (path: string, headers: Record<string, string>) =>
      fetch(`${base}${path}`, { headers });

    const session = `${LOCAL_EMAIL_API_PATH}/session`;
    const proxied = {
      [AUTH_PROXY_SECRET_HEADER]: proxyKey,
      [AUTH_CLIENT_IP_HEADER]: clientIp(),
    };
    expect((await get(session, {})).status).toBe(404);
    expect(
      (await get(session, { ...proxied, [AUTH_PROXY_SECRET_HEADER]: key }))
        .status,
    ).toBe(404);
    expect(
      (await get(session, { ...proxied, [AUTH_CLIENT_IP_HEADER]: "x" })).status,
    ).toBe(400);
    expect(await (await get(session, proxied)).json()).toEqual({
      authenticated: false,
      delivery: "email",
    });

    const signedIn = async () => {
      const id = randomUUID();
      const token = randomBytes(32).toString("base64url");
      await db.authUser.create({
        data: {
          id,
          name: "",
          email: address(),
          emailVerified: true,
          sessions: {
            create: {
              id: randomUUID(),
              token,
              expiresAt: new Date(Date.now() + 60_000),
            },
          },
        },
      });
      await provisionAccount(db, id);
      const signature = await makeSignature(token, key);
      return {
        id,
        user: await account(id),
        cookie: `${EVONE_SESSION_COOKIE}=${encodeURIComponent(`${token}.${signature}`)}`,
      };
    };
    const me = await signedIn();
    const other = await signedIn();
    const access = (id: string) => `/api/v1/auth/access/account/${id}`;
    const mine = { cookie: me.cookie, origin };
    expect((await get(access(me.user.id), mine)).status).toBe(200);
    expect((await get(access(other.user.id), mine)).status).toBe(403);
    expect(
      (
        await get(access(me.user.id), {
          cookie: me.cookie,
          origin: "http://127.0.0.1:3000",
        })
      ).status,
    ).toBe(403);

    await db.user.update({
      where: { id: me.user.id },
      data: { status: "SUSPENDED" },
    });
    expect((await get(access(me.user.id), mine)).status).toBe(403);
    await db.authSession.updateMany({
      where: { userId: me.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await get(access(me.user.id), mine)).status).toBe(401);
    await db.authSession.deleteMany({ where: { userId: other.id } });
    expect(
      (await get(access(other.user.id), { cookie: other.cookie, origin }))
        .status,
    ).toBe(401);
  } finally {
    await app.close();
  }
});

it("answers 503 when Resend refuses a code", async () => {
  const auth = createEmailAuth({
    db,
    secret: key,
    publicOrigin: origin,
    capture: resendCodeDelivery(
      { kind: "resend", apiKey: "re_synthetic", from: "signin@example.com" },
      () => Promise.resolve(new Response(null, { status: 403 })),
    ),
  });
  const response = await auth.handle(
    new Request(
      `${origin}${LOCAL_EMAIL_AUTH_PATH}/email-otp/send-verification-otp`,
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ email: address(), type: "sign-in" }),
      },
    ),
    clientIp(),
  );
  expect(response.status).toBe(503);
});

it("does not count a failed code email, but still caps the attempts", async () => {
  let fail = true;
  const auth = createEmailAuth({
    db,
    secret: key,
    publicOrigin: origin,
    capture: () => {
      if (fail) throw new Error("DEMO outage");
    },
  });
  const send = async (email: string, ip: string) =>
    (
      await auth.handle(
        new Request(
          `${origin}${LOCAL_EMAIL_AUTH_PATH}/email-otp/send-verification-otp`,
          {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ email, type: "sign-in" }),
          },
        ),
        ip,
      )
    ).status;

  const email = address();
  const ip = clientIp();
  for (let i = 0; i < 4; i++) expect(await send(email, ip)).toBe(503);
  fail = false;
  expect(await send(email, ip)).toBe(200);

  // One client spends its own attempts, not everyone's.
  fail = true;
  const target = address();
  const attacker = clientIp();
  const tries: number[] = [];
  for (let i = 0; i < 10; i++) tries.push(await send(target, attacker));
  expect(tries).toEqual([
    ...Array<number>(5).fill(503),
    ...Array<number>(5).fill(429),
  ]);
  fail = false;
  expect(await send(target, clientIp())).toBe(200);

  fail = true;
  const other = address();
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push(await send(other, clientIp()));
  expect(statuses).toEqual([...Array<number>(10).fill(503), 429]);
});

it("counts one IPv6 /64 as one client for code emails", async () => {
  const net = () =>
    `2001:db8:${randomBytes(2).toString("hex")}:${randomBytes(2).toString("hex")}`;
  const { send } = setup();
  const email = address();
  const block = net();
  const statuses: number[] = [];
  for (let i = 1; i <= 4; i++)
    statuses.push((await send(email, `${block}::${i}`)).status);
  expect(statuses).toEqual([200, 200, 200, 429]);
  expect((await send(email, `${net()}::1`)).status).toBe(200);

  // IPv4 written as IPv6 stays one client per address, not one /64 for all.
  const mapped = address();
  for (let i = 1; i <= 4; i++)
    expect((await send(mapped, `::ffff:198.51.100.${i}`)).status).toBe(200);
});
