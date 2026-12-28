import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ProductCategoryCreateRequest,
  ProductChangeRequest,
  ProductCreateRequest,
  ProductListQuery,
  ProductParams,
  ProductVariantQuery,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { ProductAdminService } from "./product-admin.service.js";

@Feature("PRODUCT_ADMIN_ENABLED")
@Controller("admin")
@UseGuards(WorkspaceAuthGuard)
export class ProductAdminController {
  constructor(private readonly products: ProductAdminService) {}
  @RateLimit("staff")
  @Get("products")
  list(@Req() req: Request, @Query() query: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(ProductListQuery, query),
    });
  }
  @RateLimit("staff")
  @Post("products")
  @HttpCode(200)
  create(@Req() req: Request, @Body() body: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      ...parseRequest(ProductCreateRequest, body),
    });
  }
  @RateLimit("staff")
  @Get("products/:id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "get",
      ...parseRequest(ProductParams, params),
    });
  }
  @RateLimit("staff")
  @Post("products/:id")
  @HttpCode(200)
  change(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "change",
      ...parseRequest(ProductParams, params),
      change: parseRequest(ProductChangeRequest, body),
    });
  }
  @RateLimit("staff")
  @Get("product-variants")
  variants(@Req() req: Request, @Query() query: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "variants",
      ...parseRequest(ProductVariantQuery, query),
    });
  }
  @RateLimit("staff")
  @Post("product-categories")
  @HttpCode(200)
  category(@Req() req: Request, @Body() body: unknown) {
    return this.products.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "category",
      input: parseRequest(ProductCategoryCreateRequest, body),
    });
  }
}
