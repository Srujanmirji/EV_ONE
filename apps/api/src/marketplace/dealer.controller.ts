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
  AdminDealerDecisionRequest,
  DealerApplicationRequest,
  DealerEnquiryActionRequest,
  DealerEnquiryParams,
  DealerInventoryActionRequest,
  DealerInventoryQuery,
  DealerInviteAcceptRequest,
  DealerInviteParams,
  DealerInviteRequest,
  DealerListingParams,
  DealerMemberParams,
  DealerParams,
  DealerEnquiryQuery,
  AdminDealerQuery,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { DealerService, type DealerCommand } from "./dealer.service.js";

@Feature("DEALERS_ENABLED")
@Controller()
@UseGuards(WorkspaceAuthGuard)
export class DealerController {
  constructor(private readonly dealers: DealerService) {}

  private run(req: Request, command: DealerCommand) {
    return this.dealers.run(req.authenticatedActor!, requestIdOf(req), command);
  }

  @RateLimit("signedIn")
  @Get("dealer/me")
  mine(@Req() req: Request) {
    return this.run(req, { kind: "mine" });
  }
  @RateLimit("dealerJoin")
  @Post("dealer/applications")
  @HttpCode(200)
  apply(@Req() req: Request, @Body() body: unknown) {
    return this.run(req, {
      kind: "apply",
      ...parseRequest(DealerApplicationRequest, body),
    });
  }
  @RateLimit("dealerJoin")
  @Post("dealer/invites/accept")
  @HttpCode(200)
  accept(@Req() req: Request, @Body() body: unknown) {
    return this.run(req, {
      kind: "accept",
      ...parseRequest(DealerInviteAcceptRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Get("dealer/:dealerId/inventory")
  inventory(
    @Req() req: Request,
    @Param() params: unknown,
    @Query() query: unknown,
  ) {
    return this.run(req, {
      kind: "inventory",
      ...parseRequest(DealerParams, params),
      ...parseRequest(DealerInventoryQuery, query),
    });
  }
  @RateLimit("signedIn")
  @Post("dealer/:dealerId/inventory/:listingId/status")
  @HttpCode(200)
  inventoryAct(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.run(req, {
      kind: "inventory-act",
      ...parseRequest(DealerListingParams, params),
      ...parseRequest(DealerInventoryActionRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Get("dealer/:dealerId/enquiries")
  enquiries(
    @Req() req: Request,
    @Param() params: unknown,
    @Query() query: unknown,
  ) {
    return this.run(req, {
      kind: "enquiries",
      ...parseRequest(DealerParams, params),
      ...parseRequest(DealerEnquiryQuery, query),
    });
  }
  @RateLimit("signedIn")
  @Post("dealer/:dealerId/enquiries/:enquiryId/status")
  @HttpCode(200)
  enquiryAct(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.run(req, {
      kind: "enquiry-act",
      ...parseRequest(DealerEnquiryParams, params),
      ...parseRequest(DealerEnquiryActionRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Get("dealer/:dealerId/team")
  team(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "team",
      ...parseRequest(DealerParams, params),
    });
  }
  @RateLimit("signedIn")
  @Post("dealer/:dealerId/invites")
  @HttpCode(200)
  invite(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.run(req, {
      kind: "invite",
      ...parseRequest(DealerParams, params),
      ...parseRequest(DealerInviteRequest, body),
    });
  }
  @RateLimit("signedIn")
  @Post("dealer/:dealerId/invites/:inviteId/revoke")
  @HttpCode(200)
  revoke(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "revoke",
      ...parseRequest(DealerInviteParams, params),
    });
  }
  @RateLimit("signedIn")
  @Post("dealer/:dealerId/members/:memberId/remove")
  @HttpCode(200)
  remove(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "remove",
      ...parseRequest(DealerMemberParams, params),
    });
  }
  @RateLimit("staff")
  @Get("admin/dealers")
  adminList(@Req() req: Request, @Query() query: unknown) {
    return this.run(req, {
      kind: "admin-list",
      ...parseRequest(AdminDealerQuery, query),
    });
  }
  @RateLimit("staff")
  @Post("admin/dealers/:dealerId/decision")
  @HttpCode(200)
  decide(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.run(req, {
      kind: "decide",
      ...parseRequest(DealerParams, params),
      decision: parseRequest(AdminDealerDecisionRequest, body),
    });
  }
}
