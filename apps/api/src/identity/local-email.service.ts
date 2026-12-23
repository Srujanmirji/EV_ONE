import { createHash, randomUUID } from "node:crypto";
import { lstat, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable } from "@nestjs/common";
import { resendCodeDelivery, smtpCodeDelivery } from "./local-email-smtp.js";
import type { DbClient } from "@evone/db";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import { createEmailAuth } from "./email-auth.js";

async function storeInInbox(directory: string, file: string, text: string) {
  const info = await lstat(directory);
  if (
    !info.isDirectory() ||
    (info.mode & 0o077) !== 0 ||
    info.uid !== process.getuid?.()
  ) {
    throw new Error(
      "The local test inbox must be a private directory owned by the API user",
    );
  }
  const pending = join(directory, randomUUID());
  await writeFile(pending, `${text}\n`, { mode: 0o600, flag: "wx" });
  try {
    await rename(pending, join(directory, file));
  } catch (error) {
    await unlink(pending);
    throw error;
  }
}

@Injectable()
export class LocalEmailService {
  readonly auth: ReturnType<typeof createEmailAuth> | null;
  /** Delivers a local-only notice. Null when no capture inbox is configured. */
  readonly notify: ((file: string, text: string) => Promise<void>) | null =
    null;

  constructor(
    @Inject(API_CONFIG) config: ApiConfig,
    @Inject(DB_CLIENT) db: DbClient,
  ) {
    const local = config.localEmail;
    if (local.mode === "disabled") {
      this.auth = null;
      return;
    }

    if (local.mode === "production") {
      this.auth = createEmailAuth({
        db,
        secret: local.secret,
        publicOrigin: local.origin,
        capture:
          local.delivery.kind === "resend"
            ? resendCodeDelivery(local.delivery)
            : smtpCodeDelivery(local.delivery),
      });
      return;
    }
    const { delivery } = local;
    if (delivery.kind === "capture")
      this.notify = (file, text) => storeInInbox(delivery.inbox, file, text);
    this.auth = createEmailAuth({
      db,
      secret: local.secret,
      ...(delivery.kind === "smtp"
        ? {
            smtpRecipient: delivery.recipient,
            capture: smtpCodeDelivery(delivery),
          }
        : {
            capture: ({ email, otp }) =>
              storeInInbox(
                delivery.inbox,
                `${createHash("sha256").update(email).digest("hex")}.txt`,
                otp,
              ),
          }),
    });
  }
}
