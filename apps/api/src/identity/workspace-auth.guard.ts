import { LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { LocalEmailService } from "./local-email.service.js";

@Injectable()
export class WorkspaceAuthGuard implements CanActivate {
  constructor(private readonly sessions: LocalEmailService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const auth = this.sessions.auth;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    http.getResponse<Response>().setHeader("Cache-Control", "no-store");
    delete req.authenticatedActor;
    const cookie = req.get("cookie");
    if (!auth || !cookie || cookie.length > 8192)
      throw new UnauthorizedException("Authentication required");
    const origin = req.get("origin");
    if ((req.method !== "GET" || origin) && origin !== LOCAL_EMAIL_ORIGIN) {
      throw new ForbiddenException("Origin not allowed");
    }
    const actor = await auth.actor(new Headers({ cookie }));
    if (!actor) throw new UnauthorizedException("Authentication required");
    req.authenticatedActor = actor;
    return true;
  }
}
