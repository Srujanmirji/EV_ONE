import { Feature } from "../common/features.js";
import {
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
import { ConsentParams } from "@evone/contracts";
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

  @Get("consents") consents(@Req() req: Request) {
    return this.run(req, { kind: "consents" });
  }

  @Post("consents/:id/withdraw") @HttpCode(200) withdraw(
    @Req() req: Request,
    @Param() params: unknown,
  ) {
    return this.run(req, {
      kind: "withdraw",
      ...parseRequest(ConsentParams, params),
    });
  }

  @Get("export") export(@Req() req: Request) {
    return this.run(req, { kind: "export" });
  }

  @Get("delete-request") deletion(@Req() req: Request) {
    return this.run(req, { kind: "deletion" });
  }

  @Post("delete-request") @HttpCode(200) requestDeletion(@Req() req: Request) {
    return this.run(req, { kind: "requestDeletion" });
  }

  @Delete("delete-request") cancelDeletion(@Req() req: Request) {
    return this.run(req, { kind: "cancelDeletion" });
  }
}
