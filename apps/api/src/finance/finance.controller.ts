import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  EmiRequest,
  FinancePartnerQuery,
  InsuranceLeadRequest,
  LoanLeadRequest,
  calculateEmi,
  type EmiResult,
} from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { FinanceService } from "./finance.service.js";

/** Public: an estimate and the approved partner names. No personal data. */
@Feature("FINANCE_LEADS_ENABLED")
@Controller()
export class FinancePublicController {
  constructor(private readonly finance: FinanceService) {}

  @RateLimit("financePublic")
  @Post("calculators/emi")
  @HttpCode(200)
  emi(
    @Body() body: unknown,
    @Req() req: Request,
  ): { data: EmiResult; meta: { requestId: string } } {
    return {
      data: calculateEmi(parseRequest(EmiRequest, body)),
      meta: { requestId: requestIdOf(req) },
    };
  }

  @RateLimit("financePublic") @Get("finance/partners") partners(
    @Query() query: unknown,
    @Req() req: Request,
  ) {
    const { purpose } = parseRequest(FinancePartnerQuery, query);
    return this.finance.partners(purpose, requestIdOf(req));
  }
}

@Feature("FINANCE_LEADS_ENABLED")
@Controller("finance/leads")
@UseGuards(WorkspaceAuthGuard)
export class FinanceLeadController {
  constructor(private readonly finance: FinanceService) {}

  @RateLimit("financeLead") @Post("loan") @HttpCode(200) loan(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.finance.submit(req.authenticatedActor!, requestIdOf(req), {
      purpose: "LOAN",
      ...parseRequest(LoanLeadRequest, body),
    });
  }

  @RateLimit("financeLead") @Post("insurance") @HttpCode(200) insurance(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.finance.submit(req.authenticatedActor!, requestIdOf(req), {
      purpose: "INSURANCE",
      ...parseRequest(InsuranceLeadRequest, body),
    });
  }
}
