import { Feature } from "../common/features.js";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Body,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ConsentParams,
  FinanceConsentParams,
  MyProfileUpdateRequest,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { AccountService, type AccountCommand } from "./account.service.js";

// No route takes a user id: the session is the only way to say whose data.
@Feature("ACCOUNT_ENABLED")
@Controller("me")
@UseGuards(WorkspaceAuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  private run(req: Request, command: AccountCommand) {
    return this.account.run(req.authenticatedActor!, requestIdOf(req), command);
  }

  @Get("profile") profile(@Req() req: Request) {
    return this.run(req, { kind: "profile" });
  }

  @RateLimit("signedIn") @Patch("profile") saveProfile(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.run(req, {
      kind: "saveProfile",
      ...parseRequest(MyProfileUpdateRequest, body),
    });
  }

  @Get("consents") consents(@Req() req: Request) {
    return this.run(req, { kind: "consents" });
  }

  @RateLimit("signedIn")
  @Post("consents/:id/withdraw")
  @HttpCode(200)
  withdraw(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "withdraw",
      ...parseRequest(ConsentParams, params),
    });
  }

  // Here, not behind the finance flag: withdrawal must outlive the feature.
  @Get("finance-leads") financeLeads(@Req() req: Request) {
    return this.run(req, { kind: "financeLeads" });
  }

  @RateLimit("signedIn")
  @Post("finance-leads/consents/:id/withdraw")
  @HttpCode(200)
  withdrawFinance(@Req() req: Request, @Param() params: unknown) {
    return this.run(req, {
      kind: "withdrawFinance",
      ...parseRequest(FinanceConsentParams, params),
    });
  }

  @RateLimit("dataExport") @Get("export") export(@Req() req: Request) {
    return this.run(req, { kind: "export" });
  }

  @Get("delete-request") deletion(@Req() req: Request) {
    return this.run(req, { kind: "deletion" });
  }

  @RateLimit("deletion")
  @Post("delete-request")
  @HttpCode(200)
  requestDeletion(@Req() req: Request) {
    return this.run(req, { kind: "requestDeletion" });
  }

  @RateLimit("deletion") @Delete("delete-request") cancelDeletion(
    @Req() req: Request,
  ) {
    return this.run(req, { kind: "cancelDeletion" });
  }
}
