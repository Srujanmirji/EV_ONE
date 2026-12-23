import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import {
  LOCAL_EMAIL_API_PATH,
  LOCAL_EMAIL_OPERATIONS,
  LOCAL_EMAIL_ORIGIN,
  type LocalEmailOperation,
} from "@evone/contracts";
import { SMTPServer } from "smtp-server";
import { expect, it } from "vitest";
import { loadConfig } from "../src/config/env.js";
import { createApp } from "../src/create-app.js";
import { databaseUrl, db } from "./support.js";

it("signs in using a code sent over SMTP to the approved address and sanitizes delivery failures", async () => {
  const email = `${randomUUID()}@example.test`;
  const from = "evone@example.test";
  const messages: {
    from: string | false;
    recipients: string[];
    text: string;
  }[] = [];
  let rejectDelivery = false;
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["AUTH", "STARTTLS"],
    onData(stream, session, callback) {
      let text = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk: string) => {
        text += chunk;
      });
      stream.once("end", () => {
        if (rejectDelivery) {
          callback(
            Object.assign(new Error("synthetic relay error"), {
              responseCode: 451,
            }),
          );
          return;
        }
        messages.push({
          from: session.envelope.mailFrom && session.envelope.mailFrom.address,
          recipients: session.envelope.rcptTo.map(({ address }) => address),
          text,
        });
        callback();
      });
      stream.once("error", callback);
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    app = await createApp({
      db,
      config: loadConfig({
        DATABASE_URL: databaseUrl,
        REDIS_URL: "redis://127.0.0.1:6379",
        NODE_ENV: "development",
        LOCAL_EMAIL_AUTH_ENABLED: "true",
        LOCAL_EMAIL_AUTH_SECRET: randomBytes(32).toString("base64url"),
        LOCAL_EMAIL_AUTH_TRANSPORT: "smtp",
        LOCAL_EMAIL_SMTP_HOST: "127.0.0.1",
        LOCAL_EMAIL_SMTP_PORT: String(
          (server.server.address() as AddressInfo).port,
        ),
        LOCAL_EMAIL_SMTP_TLS: "loopback",
        LOCAL_EMAIL_SMTP_FROM: from,
        LOCAL_EMAIL_SMTP_TEST_RECIPIENT: email,
      }),
    });
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const request = (
      operation: LocalEmailOperation,
      body?: object,
      cookie = "",
    ) =>
      fetch(`${base}${LOCAL_EMAIL_API_PATH}/${operation}`, {
        method: LOCAL_EMAIL_OPERATIONS[operation],
        headers: {
          origin: LOCAL_EMAIL_ORIGIN,
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify(body),
      });

    const unapproved = "other@example.test";
    expect(
      (await request("send", { email: unapproved, type: "sign-in" })).status,
    ).toBe(400);
    expect(
      (await request("verify", { email: unapproved, otp: "123456" })).status,
    ).toBe(400);
    expect(messages).toHaveLength(0);
    expect(
      (await request("send", { email: email.toUpperCase(), type: "sign-in" }))
        .status,
    ).toBe(200);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ from, recipients: [email] });
    const otp = /Your EVONE sign-in code is (\d{6})/.exec(
      messages[0]!.text,
    )?.[1];
    expect(otp).toHaveLength(6);
    const signedIn = await request("verify", { email, otp });
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers
      .getSetCookie()
      .find((value) =>
        value.startsWith("__Secure-evone-email-spike.session_token="),
      )
      ?.split(";")[0];
    expect(cookie).toBeTruthy();
    expect(await (await request("session", undefined, cookie)).json()).toEqual({
      authenticated: true,
      delivery: "smtp",
    });
    expect((await request("sign-out", {}, cookie)).status).toBe(200);
    expect(await (await request("session", undefined, cookie)).json()).toEqual({
      authenticated: false,
      delivery: "smtp",
    });

    rejectDelivery = true;
    const failed = await request("send", { email, type: "sign-in" });
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ ok: false });
    // Nothing listening at all, not just a refusal.
    await new Promise<void>((resolve) => server.close(resolve));
    expect((await request("send", { email, type: "sign-in" })).status).toBe(
      503,
    );
  } finally {
    await app?.close();
    await new Promise<void>((resolve) => server.close(resolve));
    await db.authSpikeUser.deleteMany({ where: { email } });
    await db.authSpikeVerification.deleteMany({
      where: { identifier: { endsWith: email } },
    });
    await db.$disconnect();
  }
});
