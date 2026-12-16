import { Controller, Get, Inject, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import {
  PublicProductListQuery,
  type PublicProductListResponse,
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
