import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  AdminOrderListQuery,
  AdminRefundDecision,
  AdminRefundHeaders,
  AdminRefundRequest,
  CheckoutQuoteRequest,
  OrderListQuery,
  OrderParams,
  OrderReviewFlagParams,
  OrderReviewResolveRequest,
} from "@evone/contracts";
import { Feature } from "../common/features.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { CheckoutService } from "./checkout.service.js";
import { OrdersAdminService } from "./orders-admin.service.js";
import { WebhookService } from "./webhook.service.js";

const idOf = (params: unknown) =>
  parseRequest(OrderParams, params).id.toLowerCase();

@Feature("CHECKOUT_ENABLED")
@Controller()
@UseGuards(WorkspaceAuthGuard)
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @RateLimit("checkout")
  @Post("checkout/quote")
  @HttpCode(200)
  quote(@Req() req: Request, @Body() body: unknown) {
    const { address } = parseRequest(CheckoutQuoteRequest, body);
    return this.checkout.quote(
      req.authenticatedActor!,
      requestIdOf(req),
      address,
    );
  }

  @RateLimit("checkout")
  @Post("checkout/orders/:id/pay")
  @HttpCode(200)
  pay(@Req() req: Request, @Param() params: unknown) {
    return this.checkout.pay(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }

  @Get("orders") list(@Req() req: Request, @Query() query: unknown) {
    return this.checkout.list(
      req.authenticatedActor!,
      requestIdOf(req),
      parseRequest(OrderListQuery, query).cursor?.toLowerCase(),
    );
  }

  @Get("orders/:id") get(@Req() req: Request, @Param() params: unknown) {
    return this.checkout.get(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }

  @RateLimit("checkout")
  @Post("orders/:id/cancel")
  @HttpCode(200)
  cancel(@Req() req: Request, @Param() params: unknown) {
    return this.checkout.cancel(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }
}

@Feature("CHECKOUT_ENABLED")
@Controller("admin")
@UseGuards(WorkspaceAuthGuard)
export class OrdersAdminController {
  constructor(private readonly admin: OrdersAdminService) {}

  @RateLimit("ordersAdmin") @Get("orders") list(
    @Req() req: Request,
    @Query() query: unknown,
  ) {
    const { view, cursor } = parseRequest(AdminOrderListQuery, query);
    return this.admin.list(
      req.authenticatedActor!,
      requestIdOf(req),
      view,
      cursor?.toLowerCase(),
    );
  }

  @RateLimit("ordersAdmin")
  @Get("orders/:id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.admin.get(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }

  @RateLimit("ordersAdmin")
  @Post("orders/:id/reconcile")
  @HttpCode(200)
  reconcile(@Req() req: Request, @Param() params: unknown) {
    return this.admin.reconcile(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }

  @RateLimit("ordersAdmin")
  @Post("orders/:id/cancel")
  @HttpCode(200)
  cancel(@Req() req: Request, @Param() params: unknown) {
    return this.admin.cancel(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
    );
  }

  @RateLimit("ordersAdmin")
  @Post("orders/:id/refunds")
  @HttpCode(200)
  requestRefund(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.admin.requestRefund(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
      parseRequest(
        AdminRefundHeaders.shape["Idempotency-Key"],
        req.get("idempotency-key"),
      ),
      parseRequest(AdminRefundRequest, body),
    );
  }

  @RateLimit("ordersAdmin")
  @Post("orders/:id/review-flags/:flagId/resolve")
  @HttpCode(200)
  resolveFlag(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    const { id, flagId } = parseRequest(OrderReviewFlagParams, params);
    return this.admin.resolveFlag(
      req.authenticatedActor!,
      requestIdOf(req),
      id.toLowerCase(),
      flagId.toLowerCase(),
      parseRequest(OrderReviewResolveRequest, body).note,
    );
  }

  @RateLimit("ordersAdmin")
  @Post("refunds/:id/decision")
  @HttpCode(200)
  decide(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.admin.decideRefund(
      req.authenticatedActor!,
      requestIdOf(req),
      idOf(params),
      parseRequest(AdminRefundDecision, body).decision,
    );
  }
}

/**
 * No session: the signature over the raw body is the authentication. No feature
 * flag either: a payment in flight must still report after checkout is turned
 * off, so it answers whenever payments are configured.
 */
@Controller("payments")
export class PaymentWebhookController {
  constructor(private readonly webhooks: WebhookService) {}

  @Post("webhook")
  @HttpCode(200)
  receive(@Req() req: RawBodyRequest<Request>) {
    return this.webhooks.receive(
      requestIdOf(req),
      req.rawBody,
      req.get("x-razorpay-signature"),
      req.get("x-razorpay-event-id"),
    );
  }
}
