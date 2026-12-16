import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { EnquiryCreateRequest, EnquiryParams } from "@evone/contracts";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { EnquiryService } from "./enquiry.service.js";

@Controller()
@UseGuards(WorkspaceAuthGuard)
export class EnquiryController {
  constructor(private readonly enquiries: EnquiryService) {}

  @Post("listings/:id/enquiries") @HttpCode(200) create(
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

  @Get("me/enquiries") list(@Req() req: Request) {
    return this.enquiries.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
    });
  }
}
