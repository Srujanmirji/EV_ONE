import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LOCAL_EMAIL_API_PATH,
  MediaReadResponse,
  MediaUploadResponse,
  LOCAL_EMAIL_OPERATIONS,
  LOCAL_EMAIL_ORIGIN,
  SellerListingResponse,
  type LocalEmailOperation,
} from "@evone/contracts";
import { expect, it } from "vitest";
import sharp from "sharp";
import { loadConfig } from "../src/config/env.js";
import { createApp } from "../src/create-app.js";
import { EVONE_EMAIL_SPIKE_ISSUER } from "../src/identity/local-email-spike.js";
import { mediaFixture } from "./media-fixture.js";
import { databaseUrl, db } from "./support.js";

it("enforces workspace and private photo ownership, roles, origin and revocation through real routes", async () => {
  const inbox = await mkdtemp(join(tmpdir(), "evone-workspace-auth-"));
  const storage = await mediaFixture();
  const app = await createApp({
    db,
    config: loadConfig({
      ...storage.env,
      NODE_ENV: "development",
      API_HOST: "127.0.0.1",
      DATABASE_URL: databaseUrl,
      REDIS_URL: "redis://127.0.0.1:6379",
      LOCAL_EMAIL_AUTH_ENABLED: "true",
      LOCAL_EMAIL_AUTH_SECRET: randomBytes(32).toString("base64url"),
      LOCAL_EMAIL_AUTH_INBOX: inbox,
    }),
  });
  const emails = new Set<string>();
  try {
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const request = (
      path: string,
      method: string,
      headers: Record<string, string>,
      body?: object,
    ) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const auth = (
      operation: LocalEmailOperation,
      body: object,
      cookie?: string,
    ) =>
      request(
        `${LOCAL_EMAIL_API_PATH}/${operation}`,
        LOCAL_EMAIL_OPERATIONS[operation],
        {
          origin: LOCAL_EMAIL_ORIGIN,
          ...(cookie ? { cookie } : {}),
        },
        body,
      );

    const signIn = async () => {
      const email = `${randomUUID()}@example.test`;
      emails.add(email);
      expect((await auth("send", { email, type: "sign-in" })).status).toBe(200);
      const digest = createHash("sha256").update(email).digest("hex");
      const code = (
        await readFile(join(inbox, `${digest}.txt`), "utf8")
      ).trim();
      const response = await auth("verify", { email, otp: code });
      expect(response.status).toBe(200);
      const cookie = response.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith("__Secure-evone-email-spike.session_token="),
        )
        ?.split(";")[0];
      expect(cookie).toBeTruthy();
      const user = await db.authSpikeUser.findUniqueOrThrow({
        where: { email },
      });
      return { cookie: cookie!, subject: user.id };
    };

    const seller = await signIn();
    const admin = await signIn();
    const sellerList = "/api/v1/seller/listings";
    const catalogue =
      "/api/v1/admin/catalogue/drafts?cursor=ffffffff-ffff-8fff-bfff-ffffffffffff";
    expect(
      (
        await request(sellerList, "GET", {
          authorization: "Bearer synthetic.legacy.token",
        })
      ).status,
    ).toBe(401);
    // Signing in alone is enough for the seller's own workspace.
    expect(
      (await request(sellerList, "GET", { cookie: seller.cookie })).status,
    ).toBe(200);

    // First sign-in already created both accounts with a USER grant.
    const provision = (subject: string, role: "USER" | "ADMIN") =>
      db.user.update({
        where: {
          authIssuer_authProviderId: {
            authIssuer: EVONE_EMAIL_SPIKE_ISSUER,
            authProviderId: subject,
          },
        },
        data:
          role === "USER"
            ? {}
            : { roles: { create: { role, scopeType: "GLOBAL" } } },
      });
    const sellerAccount = await provision(seller.subject, "USER");
    await provision(admin.subject, "ADMIN");
    expect(
      (await request(catalogue, "GET", { cookie: seller.cookie })).status,
    ).toBe(403);
    expect(
      (await request(catalogue, "GET", { cookie: admin.cookie })).status,
    ).toBe(200);
    expect(
      (await request("/api/v1/listings", "POST", { cookie: seller.cookie }, {}))
        .status,
    ).toBe(403);
    expect(
      (
        await request(
          "/api/v1/listings",
          "POST",
          { cookie: seller.cookie, origin: "https://example.test" },
          {},
        )
      ).status,
    ).toBe(403);
    const active = await request(
      "/api/v1/listings",
      "POST",
      { cookie: seller.cookie, origin: LOCAL_EMAIL_ORIGIN },
      {},
    );
    expect(active.status).toBe(200);
    expect(active.headers.get("cache-control")).toBe("no-store");
    const draft = SellerListingResponse.parse(await active.json()).data;
    const detail = `/api/v1/listings/${draft.id}`;
    expect(
      (await request(detail, "GET", { cookie: seller.cookie })).status,
    ).toBe(200);
    expect(
      (await request(detail, "GET", { cookie: admin.cookie })).status,
    ).toBe(404);

    const photoHeaders = { cookie: seller.cookie, origin: LOCAL_EMAIL_ORIGIN };
    const image = await sharp({
      create: { width: 16, height: 12, channels: 3, background: "red" },
    })
      .withMetadata()
      .png()
      .toBuffer();
    const presign = await request(
      "/api/v1/media/presign",
      "POST",
      photoHeaders,
      {
        contentType: "image/png",
        sizeBytes: image.length,
      },
    );
    expect(presign.status).toBe(200);
    const result = MediaUploadResponse.parse(await presign.json()).data;
    expect(
      (
        await fetch(result.uploadUrl, {
          method: "PUT",
          headers: result.headers,
          body: new Uint8Array(image),
        })
      ).ok,
    ).toBe(true);
    const asset = `/api/v1/media/${result.id}`;
    expect(
      (
        await request(
          `${asset}/complete`,
          "POST",
          {
            cookie: admin.cookie,
            origin: LOCAL_EMAIL_ORIGIN,
          },
          {},
        )
      ).status,
    ).toBe(404);
    expect(
      (await request(`${asset}/complete`, "POST", photoHeaders, {})).status,
    ).toBe(200);
    expect(
      (await request(`${asset}/read-url`, "GET", { cookie: admin.cookie }))
        .status,
    ).toBe(404);
    const preview = await request(`${asset}/read-url`, "GET", {
      cookie: seller.cookie,
    });
    expect(preview.status).toBe(200);
    const read = MediaReadResponse.parse(await preview.json()).data;
    expect(read.expiresInSeconds).toBe(60);
    const safe = await fetch(read.readUrl);
    expect(safe.headers.get("content-type")).toBe("image/webp");
    expect(
      (await sharp(Buffer.from(await safe.arrayBuffer())).metadata()).exif,
    ).toBeUndefined();

    const attachment = await request(`${detail}/media`, "POST", photoHeaders, {
      version: draft.version,
      mediaAssetId: result.id,
      alt: "Synthetic photo preview",
    });
    expect(attachment.status).toBe(200);
    expect(
      SellerListingResponse.parse(await attachment.json()).data.media[0]
        ?.mediaAssetId,
    ).toBe(result.id);
    expect(
      (await request(`/api/v1/used-evs/${draft.slug}`, "GET", {})).status,
    ).toBe(404);

    await db.user.update({
      where: { id: sellerAccount.id },
      data: { status: "SUSPENDED" },
    });
    expect(
      (await request(sellerList, "GET", { cookie: seller.cookie })).status,
    ).toBe(403);
    expect(
      (await request(`${asset}/read-url`, "GET", { cookie: seller.cookie }))
        .status,
    ).toBe(403);
    expect((await auth("sign-out", {}, seller.cookie)).status).toBe(200);
    expect(
      (await request(`${asset}/read-url`, "GET", { cookie: seller.cookie }))
        .status,
    ).toBe(401);
    expect((await auth("sign-out", {}, admin.cookie)).status).toBe(200);
    expect(
      (await request(catalogue, "GET", { cookie: admin.cookie })).status,
    ).toBe(401);
  } finally {
    await app.close();
    await storage.close();
    await db.authSpikeUser.deleteMany({
      where: { email: { in: [...emails] } },
    });
    for (const email of emails) {
      await db.authSpikeVerification.deleteMany({
        where: { identifier: { endsWith: email } },
      });
    }
    await db.$disconnect();
    await rm(inbox, { recursive: true, force: true });
  }
});
