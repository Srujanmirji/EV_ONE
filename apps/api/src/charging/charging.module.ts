import { Module } from "@nestjs/common";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { IdentityModule } from "../identity/identity.module.js";
import {
  ChargerReportAdminController,
  ChargerReportController,
  ChargingController,
} from "./charging.controller.js";
import { ChargingService } from "./charging.service.js";
import { CHARGER_PROVIDER, demoChargerProvider } from "./provider.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    ChargingController,
    ChargerReportController,
    ChargerReportAdminController,
  ],
  providers: [
    ChargingService,
    {
      // The only source is fictional, so production gets none at all.
      provide: CHARGER_PROVIDER,
      inject: [API_CONFIG],
      useFactory: (config: ApiConfig) =>
        config.NODE_ENV === "production" ? null : demoChargerProvider(),
    },
  ],
})
export class ChargingModule {}
