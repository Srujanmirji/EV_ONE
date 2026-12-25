import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { FeatureGuard } from "./common/features.js";
import {
  logEvent,
  reportError,
  closeTelemetry,
} from "./observability/telemetry.js";
import { RATE_LIMIT, type RateLimitOptions } from "./common/rate-limit.js";
import { API_CONFIG } from "./config/config.token.js";
import type { ApiConfig } from "./config/env.js";
import type { DbClient } from "@evone/db";
import { AccountModule } from "./account/account.module.js";
import { CalculatorsModule } from "./calculators/calculators.module.js";
import { CatalogueModule } from "./catalogue/catalogue.module.js";
import { ChargingModule } from "./charging/charging.module.js";
import { CheckoutModule } from "./checkout/checkout.module.js";
import { EditorialModule } from "./editorial/editorial.module.js";
import { FinanceModule } from "./finance/finance.module.js";
import { DB_CLIENT } from "./database/database.token.js";
import { MediaModule } from "./media/media.module.js";
import { MarketplaceModule } from "./marketplace/marketplace.module.js";
import { LocalEmailModule } from "./identity/local-email-http.js";
import { IdentityModule } from "./identity/identity.module.js";
import { HealthModule } from "./health/health.module.js";
import { READINESS_CHECKS, type ReadinessCheck } from "./health/readiness.js";

export interface AppOptions {
  config: ApiConfig;
  db: DbClient;
  readinessChecks?: ReadinessCheck[];
  /** Write limits. main.ts always sets it; tests opt in. */
  rateLimit?: RateLimitOptions;
  /** Run after the HTTP server stops, e.g. closing database pools. */
  shutdownHooks?: (() => Promise<void>)[];
}

const SHUTDOWN_HOOKS = Symbol("SHUTDOWN_HOOKS");

@Global()
@Module({})
class CoreModule {
  static register({
    config,
    db,
    readinessChecks = [],
    shutdownHooks = [],
    rateLimit,
  }: AppOptions): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: DB_CLIENT, useValue: db },
        { provide: READINESS_CHECKS, useValue: readinessChecks },
        { provide: SHUTDOWN_HOOKS, useValue: shutdownHooks },
        { provide: APP_GUARD, useClass: FeatureGuard },
        { provide: RATE_LIMIT, useValue: rateLimit ?? null },
      ],
      exports: [
        API_CONFIG,
        DB_CLIENT,
        READINESS_CHECKS,
        SHUTDOWN_HOOKS,
        RATE_LIMIT,
      ],
    };
  }
}

@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(
    @Inject(SHUTDOWN_HOOKS)
    private readonly shutdownHooks: (() => Promise<void>)[],
  ) {}

  /** Runs after in-flight requests close; proves shutdown was graceful. */
  async onApplicationShutdown(): Promise<void> {
    const results = await Promise.allSettled(
      this.shutdownHooks.map((hook) => Promise.resolve().then(hook)),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed > 0) reportError("api.shutdown_failed", { failedHooks: failed });
    logEvent("info", "api.stopped");
    await closeTelemetry();
  }

  static register(options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.register(options),
        HealthModule,
        IdentityModule,
        ...(options.config.localEmail.mode !== "disabled"
          ? [LocalEmailModule]
          : []),
        MarketplaceModule,
        CheckoutModule,
        AccountModule,
        MediaModule,
        CatalogueModule,
        EditorialModule,
        CalculatorsModule,
        ChargingModule,
        FinanceModule,
      ],
    };
  }
}
