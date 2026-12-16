import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  PublicProductDetailResponse,
  PublicProductListQuery,
  PublicProductListResponse,
} from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";

@Injectable()
export class PublicProductRepository {
  private readonly demo: { isDemo?: false };

  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.demo = config.NODE_ENV === "production" ? { isDemo: false } : {};
  }

  private async vehicles(variantId: string | undefined) {
    const published = { status: "PUBLISHED" as const, ...this.demo };
    const where = { ...published, model: { ...published, brand: published } };
    const select = {
      id: true,
      name: true,
      model: { select: { name: true, brand: { select: { name: true } } } },
    };
    const [selected, first] = await Promise.all([
      variantId
        ? this.db.evVariant.findFirst({
            where: { id: variantId, ...where },
            select,
          })
        : null,
      // ponytail: flat list capped at 300 variants; switch to search when the catalogue outgrows a select.
      this.db.evVariant.findMany({
        where,
        orderBy: [
          { model: { brand: { name: "asc" } } },
          { model: { name: "asc" } },
          { name: "asc" },
        ],
        take: 300,
        select,
      }),
    ]);
    if (variantId && !selected)
      throw new BadRequestException("Unknown vehicle");
    // The chosen vehicle must be in the options, or resubmitting the form drops it.
    const rows =
      selected && !first.some((row) => row.id === selected.id)
        ? [...first, selected]
        : first;
    return rows.map((row) => ({
      id: row.id,
      label: `${row.model.brand.name} ${row.model.name} · ${row.name}`,
    }));
  }

  async detail(
    slug: string,
    requestedVariantId: string | undefined,
  ): Promise<PublicProductDetailResponse["data"]> {
    const variantId = requestedVariantId?.toLowerCase();
    const row = await this.db.product.findFirst({
      where: { slug, active: true, ...this.demo, category: this.demo },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        pricePaise: true,
        isDemo: true,
        category: { select: { slug: true, name: true } },
        inventory: { select: { onHand: true, reserved: true } },
        compatibility: {
          // An impossible id when no vehicle is chosen: no link is read at all.
          where: {
            variantId: variantId ?? "00000000-0000-0000-0000-000000000000",
          },
          select: { status: true, notes: true },
        },
      },
    });
    if (!row) throw new NotFoundException("Product not found");
    const vehicles = await this.vehicles(variantId);
    const link = row.compatibility[0];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      pricePaise: row.pricePaise.toString(),
      category: row.category,
      inStock: !!row.inventory && row.inventory.onHand > row.inventory.reserved,
      isDemo: row.isDemo,
      fit: !variantId
        ? null
        : link?.status === "INCOMPATIBLE"
          ? "INCOMPATIBLE"
          : // A note may carry a condition ("only with an adapter"): no plain claim.
            link?.status === "CONFIRMED" && link.notes === null
            ? "CONFIRMED"
            : "UNCONFIRMED",
      vehicles,
    };
  }

  async list(
    query: PublicProductListQuery,
  ): Promise<PublicProductListResponse["data"]> {
    const { category, cursor, limit } = query;
    const variantId = query.variantId?.toLowerCase();
    const vehicles = await this.vehicles(variantId);

    const [rows, categories] = await Promise.all([
      this.db.product.findMany({
        where: {
          active: true,
          ...this.demo,
          category: { ...this.demo, ...(category ? { slug: category } : {}) },
          ...(cursor ? { id: { gt: cursor.toLowerCase() } } : {}),
          ...(variantId
            ? {
                compatibility: {
                  none: { variantId, status: "INCOMPATIBLE" as const },
                },
              }
            : {}),
        },
        orderBy: { id: "asc" },
        take: limit + 1,
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          pricePaise: true,
          isDemo: true,
          category: { select: { name: true } },
          inventory: { select: { onHand: true, reserved: true } },
          // An impossible id when no vehicle is chosen: no link is read at all.
          compatibility: {
            where: {
              status: "CONFIRMED",
              // A note may carry a condition ("only with an adapter"): no plain claim.
              notes: null,
              variantId: variantId ?? "00000000-0000-0000-0000-000000000000",
            },
            select: { id: true },
          },
        },
      }),
      this.db.productCategory.findMany({
        where: {
          ...this.demo,
          products: { some: { active: true, ...this.demo } },
        },
        orderBy: { name: "asc" },
        take: 100,
        select: { slug: true, name: true },
      }),
    ]);
    const page = rows.slice(0, limit);
    return {
      products: page.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: row.description,
        pricePaise: row.pricePaise.toString(),
        category: row.category.name,
        inStock:
          !!row.inventory && row.inventory.onHand > row.inventory.reserved,
        isDemo: row.isDemo,
        fit: !variantId
          ? null
          : row.compatibility.length
            ? "CONFIRMED"
            : "NOT_CHECKED",
      })),
      nextCursor: rows.length > limit ? page.at(-1)!.id : null,
      categories,
      vehicles,
    };
  }
}
