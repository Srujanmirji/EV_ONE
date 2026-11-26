import { LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { ClerkGuard } from "./clerk.guard.js";
import { LocalEmailService } from "./local-email.service.js";

@Injectable()
export class WorkspaceAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: LocalEmailService,
    private readonly clerk: ClerkGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const auth = this.sessions.auth;
    if (!auth) return this.clerk.canActivate(context);

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    http.getResponse<Response>().setHeader("Cache-Control", "no-store");
    delete req.authenticatedActor;
    const origin = req.get("origin");
    if ((req.method !== "GET" || origin) && origin !== LOCAL_EMAIL_ORIGIN) {
      throw new ForbiddenException("Origin not allowed");
    }
    const cookie = req.get("cookie");
    const actor =
      cookie && cookie.length <= 8192
        ? await auth.actor(new Headers({ cookie }))
        : null;
    if (!actor) throw new UnauthorizedException("Authentication required");
    req.authenticatedActor = actor;
    return true;
  }
}
