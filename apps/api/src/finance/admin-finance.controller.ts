import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  AdminFinanceAssignRequest,
  AdminFinanceLeadParams,
  AdminFinanceLeadQuery,
} from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { AdminFinanceService } from "./admin-finance.service.js";

@Feature("FINANCE_LEADS_ENABLED")
@Controller("admin/finance-leads")
@UseGuards(WorkspaceAuthGuard)
export class AdminFinanceController {
  constructor(private readonly admin: AdminFinanceService) {}

  @RateLimit("financeAdmin") @Get() list(
    @Req() req: Request,
    @Query() query: unknown,
  ) {
    return this.admin.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(AdminFinanceLeadQuery, query),
    });
  }

  @RateLimit("financeAdmin") @Post(":id/assign") @HttpCode(200) assign(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.admin.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "assign",
      ...parseRequest(AdminFinanceLeadParams, params),
      ...parseRequest(AdminFinanceAssignRequest, body),
    });
  }
}
