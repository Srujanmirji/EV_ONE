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
  ListingApproveRequest,
  ListingParams,
  ListingRejectRequest,
  ListingTakeDownRequest,
  ModerationListingQuery,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { ListingModerationService } from "./listing-moderation.service.js";

@Feature("LISTING_REVIEW_ENABLED")
@Controller("admin/listings")
@UseGuards(WorkspaceAuthGuard)
export class ListingModerationController {
  constructor(private readonly moderation: ListingModerationService) {}
  @RateLimit("staff")
  @Get()
  list(@Req() req: Request, @Query() query: unknown) {
    return this.moderation.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(ModerationListingQuery, query),
    });
  }
  @RateLimit("staff")
  @Get(":id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.moderation.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "get",
      ...parseRequest(ListingParams, params),
    });
  }
  @RateLimit("staff")
  @Post(":id/approve")
  @HttpCode(200)
  approve(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.moderation.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "approve",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingApproveRequest, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/reject")
  @HttpCode(200)
  reject(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.moderation.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "reject",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingRejectRequest, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/take-down")
  @HttpCode(200)
  takeDown(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.moderation.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "take-down",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingTakeDownRequest, body),
    });
  }
}
