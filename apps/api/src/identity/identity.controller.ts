import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { WorkspaceAuthGuard } from "./workspace-auth.guard.js";
import { PermissionGuard } from "./permission.guard.js";
import type { AccessResponse, SessionResponse } from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";

@Controller("auth")
export class IdentityController {
  @Get("access/:scope/:scopeId")
  // Decorators apply bottom up: session, then limit, then permission.
  @UseGuards(PermissionGuard)
  @RateLimit("signedIn")
  @UseGuards(WorkspaceAuthGuard)
  access(@Req() req: Request): AccessResponse {
    return {
      data: { authorized: true },
      meta: { requestId: requestIdOf(req) },
    };
  }

  @Get("session")
  @UseGuards(WorkspaceAuthGuard)
  session(@Req() req: Request): SessionResponse {
    return {
      data: { authenticated: true },
      meta: { requestId: requestIdOf(req) },
    };
  }
}
