import { installFatalHandlers } from "./observability/fatal.js";
import { loadFeatures } from "./common/features.js";
import "reflect-metadata";
import {
  initTelemetry,
  closeTelemetry,
  logEvent,
  reportError,
  safeFields,
} from "./observability/telemetry.js";
import { once } from "node:events";
import { createDbClient } from "@evone/db";
import {
  Module,
  type BeforeApplicationShutdown,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { loadWorkerConfig, SettingsError } from "./queue/config.js";
import {
  CLEANUP_EVENT,
  CLEANUP_EVERY_MS,
  cleanup,
  cleanupStorage,
} from "./maintenance/cleanup.js";
import { workerPayments } from "./checkout/payment-config.js";
import { paymentProvider } from "./checkout/provider.js";
import {
  createFoundationQueue,
  createFoundationWorker,
  processProbe,
} from "./queue/foundation.js";
import {
  FINANCE_SWEEP_EVENT,
  FINANCE_SWEEP_EVERY_MS,
  partnerAdapters,
  sweepFinance,
} from "./finance/dispatch.js";
import { loadNoticeConfig } from "./notices/config.js";
import { noticeSender } from "./notices/sender.js";
import {
  NOTICE_SWEEP_EVENT,
  NOTICE_SWEEP_EVERY_MS,
  sweepNotices,
} from "./notices/sweep.js";
import { createWorkerHealthServer } from "./queue/worker-health.js";

@Module({})
class WorkerModule implements BeforeApplicationShutdown, OnApplicationShutdown {
  readonly config = loadWorkerConfig(process.env);
  readonly notices = loadNoticeConfig(process.env);
  readonly db = this.config.DATABASE_URL
    ? createDbClient(this.config.DATABASE_URL)
    : null;
  private readonly storage = cleanupStorage(process.env);
  private readonly payments = workerPayments(process.env);
  private readonly provider = this.payments
    ? paymentProvider(this.payments)
    : null;
  /** Off unless exactly "true", as in the API. */
  readonly finance = loadFeatures(
    process.env,
    process.env.NODE_ENV ?? "development",
  ).FINANCE_LEADS_ENABLED;
  private readonly adapters = partnerAdapters(process.env.NODE_ENV);
  private readonly send = this.notices ? noticeSender(this.notices) : null;
  readonly worker = createFoundationWorker(
    this.config.REDIS_URL,
    async (job) => {
      if (job.name === CLEANUP_EVENT)
        return this.db ? cleanup(this.db, this.storage, this.provider) : {};
      if (job.name === FINANCE_SWEEP_EVENT)
        return this.db && this.finance
          ? sweepFinance(this.db, this.adapters)
          : { sent: 0 };
      if (job.name !== NOTICE_SWEEP_EVENT) return processProbe(job);
      // A schedule left in Redis from an earlier run does nothing when off.
      return this.db && this.send
        ? sweepNotices(this.db, this.send)
        : { sent: 0 };
    },
  );
  readonly health = createWorkerHealthServer(this.worker);

  beforeApplicationShutdown(): void {
    this.health.setDraining();
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.worker.close();
      await this.db?.$disconnect();
      logEvent("info", "worker.stopped");
    } catch {
      reportError("worker.shutdown_failed");
      process.exitCode = 1;
    } finally {
      await new Promise<void>((resolve) => this.health.close(() => resolve()));
      await closeTelemetry();
    }
  }
}

installFatalHandlers();

async function main() {
  // Validate before Nest starts; invalid values must never reach its logger.
  loadWorkerConfig(process.env);
  loadNoticeConfig(process.env);
  cleanupStorage(process.env);
  workerPayments(process.env);
  initTelemetry(process.env);
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: false,
    abortOnError: false,
  });
  app.enableShutdownHooks();
  const module = app.get(WorkerModule);
  module.health.listen(
    module.config.WORKER_HEALTH_PORT,
    module.config.WORKER_HEALTH_HOST,
  );
  await once(module.health, "listening");
  await module.worker.waitUntilReady();
  if (module.db) {
    const queue = createFoundationQueue(module.config.REDIS_URL);
    await queue.waitUntilReady();
    if (module.notices)
      await queue.upsertJobScheduler(
        "email-notices",
        { every: NOTICE_SWEEP_EVERY_MS },
        { name: NOTICE_SWEEP_EVENT, data: {} },
      );
    if (module.finance)
      await queue.upsertJobScheduler(
        "finance-dispatch",
        { every: FINANCE_SWEEP_EVERY_MS },
        { name: FINANCE_SWEEP_EVENT, data: {} },
      );
    await queue.upsertJobScheduler(
      "cleanup",
      { every: CLEANUP_EVERY_MS },
      { name: CLEANUP_EVENT, data: {} },
    );
    await queue.close();
  }
  const address = module.health.address();
  logEvent("info", "worker.ready", {
    ...(address && typeof address !== "string" ? { port: address.port } : {}),
  });
}

main().catch(async (error: unknown) => {
  reportError(
    "worker.start_failed",
    error instanceof SettingsError
      ? safeFields({ configKeys: error.invalidKeys })
      : {},
  );
  await closeTelemetry();
  process.exit(1);
});
