import { Controller, Get, Inject, Param, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import {
  PublicProductDetailQuery,
  type PublicProductDetailResponse,
  PublicProductListQuery,
  type PublicProductListResponse,
  PublicProductPathParams,
} from "@evone/contracts";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { PublicProductRepository } from "./public-product.repository.js";

@Controller("products")
export class PublicProductController {
  constructor(
    @Inject(PublicProductRepository)
    private readonly repo: PublicProductRepository,
  ) {}

  @Get(":slug")
  async detail(
    @Param() params: unknown,
    @Query() query: unknown,
    @Req() req: Request,
  ): Promise<PublicProductDetailResponse> {
    const { slug } = parseRequest(PublicProductPathParams, params);
    const { variantId } = parseRequest(PublicProductDetailQuery, query);
    return {
      data: await this.repo.detail(slug, variantId),
      meta: { requestId: requestIdOf(req) },
    };
  }

  @Get()
  async list(
    @Query() query: unknown,
    @Req() req: Request,
  ): Promise<PublicProductListResponse> {
    return {
      data: await this.repo.list(parseRequest(PublicProductListQuery, query)),
      meta: { requestId: requestIdOf(req) },
    };
  }
}
