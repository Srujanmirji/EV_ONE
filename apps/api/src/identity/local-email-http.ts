import {
  LOCAL_EMAIL_OPERATIONS,
  LOCAL_EMAIL_ORIGIN,
  type LocalEmailOperation,
} from "@evone/contracts";
import { All, Body, Controller, Module, Param, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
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
  constructor(private readonly sessions: LocalEmailService) {}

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
    const upstream = await auth.handle(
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

@Module({ imports: [IdentityModule], controllers: [LocalEmailController] })
export class LocalEmailModule {}
