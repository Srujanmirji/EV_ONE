import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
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

  async list(
    query: PublicProductListQuery,
  ): Promise<PublicProductListResponse["data"]> {
    const { category, cursor, limit } = query;
    const variantId = query.variantId?.toLowerCase();
    const published = { status: "PUBLISHED" as const, ...this.demo };
    const variantWhere = {
      ...published,
      model: { ...published, brand: published },
    };
    const variantSelect = {
      id: true,
      name: true,
      model: { select: { name: true, brand: { select: { name: true } } } },
    };
    const selected = variantId
      ? await this.db.evVariant.findFirst({
          where: { id: variantId, ...variantWhere },
          select: variantSelect,
        })
      : null;
    if (variantId && !selected)
      throw new BadRequestException("Unknown vehicle");

    const [rows, categories, firstVariants] = await Promise.all([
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
      // ponytail: flat list capped at 300 variants; switch to search when the catalogue outgrows a select.
      this.db.evVariant.findMany({
        where: variantWhere,
        orderBy: [
          { model: { brand: { name: "asc" } } },
          { model: { name: "asc" } },
          { name: "asc" },
        ],
        take: 300,
        select: variantSelect,
      }),
    ]);
    // The chosen vehicle must be in the options, or resubmitting the form drops it.
    const variants =
      selected && !firstVariants.some((row) => row.id === selected.id)
        ? [...firstVariants, selected]
        : firstVariants;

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
      vehicles: variants.map((row) => ({
        id: row.id,
        label: `${row.model.brand.name} ${row.model.name} · ${row.name}`,
      })),
    };
  }
}
