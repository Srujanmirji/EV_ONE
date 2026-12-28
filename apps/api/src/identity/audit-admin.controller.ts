import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { AdminAuditQuery } from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { AuditAdminService } from "./audit-admin.service.js";
import { WorkspaceAuthGuard } from "./workspace-auth.guard.js";

@Feature("AUDIT_ADMIN_ENABLED")
@Controller("admin/audit-events")
@UseGuards(WorkspaceAuthGuard)
export class AuditAdminController {
  constructor(private readonly audit: AuditAdminService) {}

  @RateLimit("staff")
  @Get()
  list(@Req() req: Request, @Query() query: unknown) {
    return this.audit.list(
      req.authenticatedActor!,
      requestIdOf(req),
      parseRequest(AdminAuditQuery, query),
    );
  }
}
