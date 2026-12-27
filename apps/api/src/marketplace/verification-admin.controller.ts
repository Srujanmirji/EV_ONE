import { Feature } from "../common/features.js";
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
  InspectionPartnerCreateRequest,
  InspectionPartnerStatusRequest,
  PublicListingPathParams,
  VerificationListQuery,
  VerificationParams,
  VerificationSubmitRequest,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import {
  type Command,
  VerificationAdminService,
} from "./verification-admin.service.js";

@Feature("VERIFICATION_ADMIN_ENABLED")
@Controller("admin")
@UseGuards(WorkspaceAuthGuard)
export class VerificationAdminController {
  constructor(private readonly verifications: VerificationAdminService) {}

  private run(req: Request, command: Command) {
    return this.verifications.run(
      req.authenticatedActor!,
      requestIdOf(req),
      command,
    );
  }

  @RateLimit("staff")
  @Get("verifications")
  list(@Req() req: Request, @Query() query: unknown) {
    return this.run(req, {
      kind: "list",
      ...parseRequest(VerificationListQuery, query),
    });
  }
  @RateLimit("staff")
  @Post("verifications")
  @HttpCode(200)
  submit(@Req() req: Request, @Body() body: unknown) {
    return this.run(req, {
      kind: "submit",
      ...parseRequest(VerificationSubmitRequest, body),
    });
  }
  @RateLimit("staff")
  @Post("verifications/:id/approve")
  @HttpCode(200)
  approve(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "approve",
      ...parseRequest(VerificationParams, params),
    });
  }
  @RateLimit("staff")
  @Post("verifications/:id/revoke")
  @HttpCode(200)
  revoke(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "revoke",
      ...parseRequest(VerificationParams, params),
    });
  }
  @RateLimit("staff")
  @Get("verification-listings/:slug")
  listing(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "listing",
      ...parseRequest(PublicListingPathParams, params),
    });
  }
  @RateLimit("staff")
  @Get("inspection-partners")
  partners(@Req() req: Request) {
    return this.run(req, { kind: "partners" });
  }
  @RateLimit("staff")
  @Post("inspection-partners")
  @HttpCode(200)
  register(@Req() req: Request, @Body() body: unknown) {
    return this.run(req, {
      kind: "register",
      ...parseRequest(InspectionPartnerCreateRequest, body),
    });
  }
  @RateLimit("staff")
  @Post("inspection-partners/:id/status")
  @HttpCode(200)
  status(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.run(req, {
      kind: "partnerStatus",
      ...parseRequest(VerificationParams, params),
      ...parseRequest(InspectionPartnerStatusRequest, body),
    });
  }
}
