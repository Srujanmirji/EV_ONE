import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Query,
  Req,
  StreamableFile,
} from "@nestjs/common";
import type { Request } from "express";
import {
  PublicProductDetailQuery,
  type PublicProductDetailResponse,
  PublicProductListQuery,
  type PublicProductListResponse,
  PublicProductPathParams,
  PublicProductPhotoParams,
} from "@evone/contracts";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { MediaStorage } from "../media/storage.js";
import { PublicProductRepository } from "./public-product.repository.js";

@Controller("products")
export class PublicProductController {
  constructor(
    @Inject(PublicProductRepository)
    private readonly repo: PublicProductRepository,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
  ) {}

  @Get(":slug/photos/:photoId")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async photo(@Param() params: unknown): Promise<StreamableFile> {
    const { slug, photoId } = parseRequest(PublicProductPhotoParams, params);
    const key = await this.repo.findPhotoKey(slug, photoId);
    if (!key) throw new NotFoundException("Photo not found");

    const bytes = await this.storage.preview(key);
    // Check again: the product may have been deactivated during storage I/O.
    if ((await this.repo.findPhotoKey(slug, photoId)) !== key)
      throw new NotFoundException("Photo not found");

    return new StreamableFile(bytes, { type: "image/webp" });
  }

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
