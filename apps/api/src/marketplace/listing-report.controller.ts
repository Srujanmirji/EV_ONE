import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  AdminListingReportDecision,
  AdminListingReportParams,
  AdminListingReportQuery,
  ListingParams,
  ListingReportCreate,
} from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { ListingReportService } from "./listing-report.service.js";

// The review flag, so nobody can report into a queue that is off.
@Feature("LISTING_REVIEW_ENABLED")
@Controller("listings")
@UseGuards(WorkspaceAuthGuard)
export class ListingReportController {
  constructor(private readonly reports: ListingReportService) {}

  @RateLimit("listingReport")
  @Post(":id/reports")
  @HttpCode(200)
  create(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.reports.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      listingId: parseRequest(ListingParams, params).id,
      ...parseRequest(ListingReportCreate, body),
    });
  }
}

@Feature("LISTING_REVIEW_ENABLED")
@Controller("admin/listing-reports")
@UseGuards(WorkspaceAuthGuard)
export class ListingReportAdminController {
  constructor(private readonly reports: ListingReportService) {}

  @RateLimit("listingReportAdmin")
  @Get()
  @Header("Cache-Control", "no-store")
  list(@Req() req: Request, @Query() query: unknown) {
    return this.reports.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(AdminListingReportQuery, query),
    });
  }

  @RateLimit("listingReportAdmin")
  @Post(":id/status")
  @HttpCode(200)
  decide(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.reports.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "decide",
      ...parseRequest(AdminListingReportParams, params),
      ...parseRequest(AdminListingReportDecision, body),
    });
  }
}
