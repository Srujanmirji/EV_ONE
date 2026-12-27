import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  EnquiryCreateRequest,
  EnquiryParams,
  FavouriteParams,
  FavouriteRequest,
  SellerEnquiryActionRequest,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { EnquiryService } from "./enquiry.service.js";

@Feature("ENQUIRIES_ENABLED")
@Controller()
@UseGuards(WorkspaceAuthGuard)
export class EnquiryController {
  constructor(private readonly enquiries: EnquiryService) {}

  @RateLimit("enquiry") @Post("listings/:id/enquiries") @HttpCode(200) create(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      ...parseRequest(EnquiryParams, params),
      ...parseRequest(EnquiryCreateRequest, body),
    });
  }

  @Get("seller/enquiries") inbox(@Req() req: Request) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "inbox",
    });
  }

  @RateLimit("signedIn")
  @Post("seller/enquiries/:id/status")
  @HttpCode(200)
  act(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "act",
      ...parseRequest(EnquiryParams, params),
      ...parseRequest(SellerEnquiryActionRequest, body),
    });
  }

  @Get("me/favourites") favourites(@Req() req: Request) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "favourites",
    });
  }

  @RateLimit("favourite") @Post("me/favourites") @HttpCode(200) save(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "save",
      id: parseRequest(FavouriteRequest, body).listingId,
    });
  }

  @RateLimit("favourite") @Delete("me/favourites/:id") unsave(
    @Req() req: Request,
    @Param() params: unknown,
  ) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "unsave",
      ...parseRequest(FavouriteParams, params),
    });
  }

  @Get("me/enquiries") list(@Req() req: Request) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
    });
  }
}
