import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import {
  AUTH_CLIENT_IP_HEADER,
  AUTH_PROXY_SECRET_HEADER,
  LOCAL_EMAIL_OPERATIONS,
  type LocalEmailOperation,
} from "@evone/contracts";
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
import { IdentityModule } from "./identity.module.js";
import { LocalEmailService } from "./local-email.service.js";
import { LOCAL_EMAIL_AUTH_PATH } from "./local-email-spike.js";

const paths: Record<LocalEmailOperation, string> = {
  send: "/email-otp/send-verification-otp",
  verify: "/sign-in/email-otp",
  session: "/get-session",
  "sign-out": "/sign-out",
};

@Controller("dev/email-auth")
class LocalEmailController {
  constructor(
    private readonly sessions: LocalEmailService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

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
    const auth = this.sessions.auth;
    if (!auth) {
      res.sendStatus(404);
      return;
    }
    // In production only the web server may call this: it alone knows the
    // client IP that rate limits are keyed on.
    let clientIp: string | undefined;
    const settings = this.config.localEmail;
    if (settings.mode === "production") {
      const given = Buffer.from(req.get(AUTH_PROXY_SECRET_HEADER) ?? "");
      const expected = Buffer.from(settings.proxySecret);
      if (
        given.length !== expected.length ||
        !timingSafeEqual(given, expected)
      ) {
        res.sendStatus(404);
        return;
      }
      clientIp = req.get(AUTH_CLIENT_IP_HEADER) ?? "";
      if (!isIP(clientIp)) {
        res.sendStatus(400);
        return;
      }
    }
    const upstream = await auth.handle(
      new Request(`${auth.origin}${LOCAL_EMAIL_AUTH_PATH}${paths[operation]}`, {
        method: req.method,
        headers: {
          "content-type": "application/json",
          cookie: req.get("cookie") ?? "",
          origin: req.get("origin") ?? "",
        },
        body: req.method === "POST" ? JSON.stringify(body) : undefined,
      }),
      clientIp,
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

@Module({ imports: [IdentityModule], controllers: [LocalEmailController] })
export class LocalEmailModule {}
