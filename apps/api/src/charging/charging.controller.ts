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
  AdminChargerReportDecision,
  AdminChargerReportParams,
  AdminChargerReportQuery,
  ChargerListQuery,
  ChargerReportCreate,
  ChargerStationParams,
} from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { ChargingService } from "./charging.service.js";

/** Public. Never cached: availability goes stale in minutes. */
@Feature("CHARGING_ENABLED")
@Controller("charging/stations")
export class ChargingController {
  constructor(private readonly charging: ChargingService) {}

  @RateLimit("chargingPublic")
  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() req: Request, @Query() query: unknown) {
    const requestId = requestIdOf(req);
    return {
      data: await this.charging.list(
        requestId,
        parseRequest(ChargerListQuery, query),
      ),
      meta: { requestId },
    };
  }

  @RateLimit("chargingPublic")
  @Get(":id")
  @Header("Cache-Control", "no-store")
  async station(@Req() req: Request, @Param() params: unknown) {
    const requestId = requestIdOf(req);
    const { id } = parseRequest(ChargerStationParams, params);
    return {
      data: await this.charging.station(requestId, id),
      meta: { requestId },
    };
  }
}

@Feature("CHARGING_ENABLED")
@Controller("charging/stations")
@UseGuards(WorkspaceAuthGuard)
export class ChargerReportController {
  constructor(private readonly charging: ChargingService) {}

  @RateLimit("chargerReport")
  @Post(":id/reports")
  @HttpCode(200)
  create(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.charging.report(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      stationId: parseRequest(ChargerStationParams, params).id,
      ...parseRequest(ChargerReportCreate, body),
    });
  }
}

@Feature("CHARGING_ENABLED")
@Controller("admin/charger-reports")
@UseGuards(WorkspaceAuthGuard)
export class ChargerReportAdminController {
  constructor(private readonly charging: ChargingService) {}

  @RateLimit("chargerAdmin") @Get() list(
    @Req() req: Request,
    @Query() query: unknown,
  ) {
    return this.charging.report(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(AdminChargerReportQuery, query),
    });
  }

  @RateLimit("chargerAdmin")
  @Post(":id/status")
  @HttpCode(200)
  decide(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.charging.report(req.authenticatedActor!, requestIdOf(req), {
      kind: "decide",
      ...parseRequest(AdminChargerReportParams, params),
      ...parseRequest(AdminChargerReportDecision, body),
    });
  }
}
