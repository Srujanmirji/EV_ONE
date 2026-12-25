import { Module } from "@nestjs/common";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { IdentityModule } from "../identity/identity.module.js";
import {
  CheckoutController,
  OrdersAdminController,
  PaymentWebhookController,
} from "./checkout.controller.js";
import { CheckoutService } from "./checkout.service.js";
import { OrdersAdminService } from "./orders-admin.service.js";
import { PAYMENT_PROVIDER, paymentProvider } from "./provider.js";
import { WebhookService } from "./webhook.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    CheckoutController,
    OrdersAdminController,
    PaymentWebhookController,
  ],
  providers: [
    CheckoutService,
    OrdersAdminService,
    WebhookService,
    {
      provide: PAYMENT_PROVIDER,
      inject: [API_CONFIG],
      // Null only while payments are unconfigured; every route then answers 404.
      useFactory: (config: ApiConfig) =>
        config.payments ? paymentProvider(config.payments) : null,
    },
  ],
})
export class CheckoutModule {}
