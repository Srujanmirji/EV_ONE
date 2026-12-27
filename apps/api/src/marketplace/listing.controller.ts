import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ListingCreateRequest,
  ListingSaveRequest,
  ListingSubmitRequest,
  ListingStatusRequest,
  ListingAttachRequest,
  ListingPhotoEditRequest,
  ListingPhotoDeleteRequest,
  ListingParams,
  ListingPhotoParams,
  SellerListQuery,
} from "@evone/contracts";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { parseRequest } from "../common/validation.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { ListingService } from "./listing.service.js";
@Feature("LOCAL_SELL_ENABLED")
@Controller()
@UseGuards(WorkspaceAuthGuard)
export class ListingController {
  constructor(private readonly listings: ListingService) {}
  @RateLimit("signedIn")
  @Get("seller/listings")
  list(@Req() req: Request, @Query() query: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(SellerListQuery, query),
    });
  }
  @RateLimit("listing") @Post("listings") @HttpCode(200) create(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      ...parseRequest(ListingCreateRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Get("listings/:id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "get",
      ...parseRequest(ListingParams, params),
    });
  }
  @RateLimit("signedIn")
  @Patch("listings/:id")
  save(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "save",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingSaveRequest, body),
    });
  }
  @RateLimit("listing") @Post("listings/:id/submit") @HttpCode(200) submit(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "submit",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingSubmitRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Post("listings/:id/status")
  @HttpCode(200)
  status(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "status",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingStatusRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Post("listings/:id/media")
  @HttpCode(200)
  attach(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "attach",
      ...parseRequest(ListingParams, params),
      ...parseRequest(ListingAttachRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Patch("listings/:id/media/:photoId")
  photo(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "photo",
      ...parseRequest(ListingPhotoParams, params),
      ...parseRequest(ListingPhotoEditRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Delete("listings/:id/media/:photoId")
  remove(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.listings.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "remove",
      ...parseRequest(ListingPhotoParams, params),
      ...parseRequest(ListingPhotoDeleteRequest, body),
    });
  }
}
