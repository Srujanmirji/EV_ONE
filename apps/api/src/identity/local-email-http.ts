import { createHash, randomUUID } from "node:crypto";
import { lstat, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  LOCAL_EMAIL_OPERATIONS,
  LOCAL_EMAIL_ORIGIN,
  type LocalEmailOperation,
} from "@evone/contracts";
import type { DbClient } from "@evone/db";
import {
  All,
  Body,
  Controller,
  Inject,
  Module,
  Param,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import {
  createLocalEmailSpike,
  LOCAL_EMAIL_AUTH_PATH,
} from "./local-email-spike.js";

const paths: Record<LocalEmailOperation, string> = {
  send: "/email-otp/send-verification-otp",
  verify: "/sign-in/email-otp",
  session: "/get-session",
  "sign-out": "/sign-out",
};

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

@Controller("dev/email-auth")
class LocalEmailController {
  private readonly auth;

  constructor(
    @Inject(API_CONFIG) config: ApiConfig,
    @Inject(DB_CLIENT) db: DbClient,
  ) {
    const local = config.localEmail;
    if (local.mode !== "local") throw new Error("Local email auth is disabled");
    this.auth = createLocalEmailSpike({
      db,
      secret: local.secret,
      capture: ({ email, otp }) => storeCode(local.inbox, email, otp),
    });
  }

  @All(":operation")
  async handle(
    @Param("operation") name: string,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.setHeader("Cache-Control", "no-store");
    if (!Object.hasOwn(LOCAL_EMAIL_OPERATIONS, name)) {
      res.sendStatus(404);
      return;
    }
    const operation = name as LocalEmailOperation;
    if (req.method !== LOCAL_EMAIL_OPERATIONS[operation]) {
      res.sendStatus(405);
      return;
    }
    const upstream = await this.auth.handle(
      new Request(
        `${LOCAL_EMAIL_ORIGIN}${LOCAL_EMAIL_AUTH_PATH}${paths[operation]}`,
        {
          method: req.method,
          headers: {
            "content-type": "application/json",
            cookie: req.get("cookie") ?? "",
            origin: req.get("origin") ?? "",
          },
          body: req.method === "POST" ? JSON.stringify(body) : undefined,
        },
      ),
    );
    for (const cookie of upstream.headers.getSetCookie())
      res.append("Set-Cookie", cookie);
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) res.setHeader("Retry-After", retryAfter);
    res
      .status(upstream.status)
      .type("application/json")
      .send(await upstream.text());
  }
}

@Module({ controllers: [LocalEmailController] })
export class LocalEmailModule {}
