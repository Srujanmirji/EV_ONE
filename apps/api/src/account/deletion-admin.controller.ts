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
  AdminDeletionDecision,
  AdminDeletionParams,
  AdminDeletionQuery,
} from "@evone/contracts";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { DeletionAdminService } from "./deletion-admin.service.js";

@Controller("admin/deletion-requests")
@UseGuards(WorkspaceAuthGuard)
export class DeletionAdminController {
  constructor(private readonly admin: DeletionAdminService) {}

  @Get() list(@Req() req: Request, @Query() query: unknown) {
    return this.admin.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(AdminDeletionQuery, query),
    });
  }

  @Post(":id/status") @HttpCode(200) decide(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.admin.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "decide",
      ...parseRequest(AdminDeletionParams, params),
      ...parseRequest(AdminDeletionDecision, body),
    });
  }
}
