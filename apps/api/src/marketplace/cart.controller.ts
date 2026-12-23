import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { CartItemParams, CartItemRequest } from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { CartService } from "./cart.service.js";

@Feature("CART_ENABLED")
@Controller("cart")
@UseGuards(WorkspaceAuthGuard)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get() read(@Req() req: Request) {
    return this.cart.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "read",
    });
  }

  @RateLimit("cartSet") @Put("items/:productId") set(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.cart.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "set",
      ...parseRequest(CartItemParams, params),
      ...parseRequest(CartItemRequest, body),
    });
  }

  @RateLimit("cartRemove") @Delete("items/:productId") remove(
    @Req() req: Request,
    @Param() params: unknown,
  ) {
    return this.cart.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "remove",
      ...parseRequest(CartItemParams, params),
    });
  }
}
