import { createHash, randomUUID } from "node:crypto";
import { lstat, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable } from "@nestjs/common";
import { smtpCodeDelivery } from "./local-email-smtp.js";
import type { DbClient } from "@evone/db";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import { createLocalEmailSpike } from "./local-email-spike.js";

async function storeCode(directory: string, email: string, otp: string) {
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
  const name = createHash("sha256").update(email).digest("hex");
  const pending = join(directory, randomUUID());
  await writeFile(pending, `${otp}\n`, { mode: 0o600, flag: "wx" });
  try {
    await rename(pending, join(directory, `${name}.txt`));
  } catch (error) {
    await unlink(pending);
    throw error;
  }
}

@Injectable()
export class LocalEmailService {
  readonly auth: ReturnType<typeof createLocalEmailSpike> | null;

  constructor(
    @Inject(API_CONFIG) config: ApiConfig,
    @Inject(DB_CLIENT) db: DbClient,
  ) {
    const local = config.localEmail;
    if (local.mode === "disabled") {
      this.auth = null;
      return;
    }

    const { delivery } = local;
    this.auth = createLocalEmailSpike({
      db,
      secret: local.secret,
      ...(delivery.kind === "smtp"
        ? {
            smtpRecipient: delivery.recipient,
            capture: smtpCodeDelivery(delivery),
          }
        : {
            capture: ({ email, otp }) => storeCode(delivery.inbox, email, otp),
          }),
    });
  }
}
