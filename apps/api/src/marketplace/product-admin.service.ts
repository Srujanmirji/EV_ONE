import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type {
  AdminProduct,
  ProductCategoryCreateRequest,
  ProductChangeRequest,
  ProductFields,
} from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { previewAssetSelect, previewKey } from "../media/public-photos.js";
import { MediaStorage } from "../media/storage.js";
import { reportError } from "../observability/telemetry.js";

type Command =
  | { kind: "list"; cursor?: string }
  | { kind: "get"; id: string }
  | { kind: "create"; fields: ProductFields }
  | { kind: "change"; id: string; change: ProductChangeRequest }
  | { kind: "variants"; q: string }
  | { kind: "category"; input: ProductCategoryCreateRequest };

type Tx = Parameters<Parameters<DbClient["$transaction"]>[0]>[0];
type Outcome =
  | { data: unknown; resourceId?: string }
  | { error: { status: number; message: string } };

const fail = (status: number, message: string) => ({
  error: { status, message },
});
const stale = fail(409, "This product changed elsewhere. Reload it and retry.");

const include = {
  inventory: true,
  media: { orderBy: { position: "asc" as const } },
  compatibility: {
    orderBy: { createdAt: "asc" as const },
    include: {
      variant: { include: { model: { include: { brand: true } } } },
    },
  },
};
const vehicle = (variant: {
  name: string;
  model: { name: string; brand: { name: string } };
}) => `${variant.model.brand.name} ${variant.model.name} · ${variant.name}`;

@Injectable()
export class ProductAdminService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    private readonly storage: MediaStorage,
  ) {}

  /** Short-lived links to sanitized photos; null when one cannot be made. */
  private async photos(
    tx: Tx,
    media: { id: string; alt: string; objectKey: string }[],
  ) {
    const assets = await tx.mediaAsset.findMany({
      where: {
        id: {
          in: media.flatMap(
            ({ objectKey }) =>
              /^ready\/([a-f0-9-]{36})\//.exec(objectKey)?.[1] ?? [],
          ),
        },
      },
      select: previewAssetSelect,
    });
    const safe = new Set(assets.map(previewKey));
    return Promise.all(
      media.map(async ({ id, alt, objectKey }) => ({
        id,
        alt,
        previewUrl: safe.has(objectKey)
          ? await this.storage.readUrl(objectKey).catch(() => null)
          : null,
      })),
    );
  }

  private async view(tx: Tx, id: string): Promise<AdminProduct> {
    const row = await tx.product.findUniqueOrThrow({ where: { id }, include });
    return {
      id: row.id,
      updatedAt: row.updatedAt.toISOString(),
      fields: {
        sku: row.sku,
        slug: row.slug,
        name: row.name,
        description: row.description,
        categoryId: row.categoryId,
        pricePaise: row.pricePaise.toString(),
        taxClass: row.taxClass,
        active: row.active,
      },
      inventory: {
        onHand: row.inventory?.onHand ?? 0,
        reserved: row.inventory?.reserved ?? 0,
        version: row.inventory?.version ?? 1,
      },
      photos: await this.photos(tx, row.media),
      compatibility: row.compatibility.map((link) => ({
        variantId: link.variantId,
        vehicle: vehicle(link.variant),
        status: link.status,
        notes: link.notes,
        validatedAt: link.validatedAt?.toISOString() ?? null,
      })),
    };
  }

  private async apply(
    tx: Tx,
    userId: string,
    id: string,
    change: ProductChangeRequest,
  ): Promise<Outcome> {
    // One writer per product at a time, so the checks below stay true until commit.
    await tx.$queryRaw`SELECT id FROM products WHERE id=${id}::uuid FOR UPDATE`;
    const product = await tx.product.findUnique({
      where: { id },
      include: { inventory: true },
    });
    if (!product) return fail(404, "Product not found");

    switch (change.action) {
      case "DETAILS": {
        if (product.updatedAt.toISOString() !== change.updatedAt) return stale;
        // A new SKU or name may be a different item; nobody has checked that it fits.
        if (
          change.fields.sku !== product.sku ||
          change.fields.name !== product.name
        )
          await tx.productCompatibility.updateMany({
            where: { productId: id, status: "CONFIRMED" },
            data: {
              status: "UNCONFIRMED",
              validatedById: null,
              validatedAt: null,
            },
          });
        await tx.product.update({
          where: { id },
          data: {
            ...change.fields,
            pricePaise: BigInt(change.fields.pricePaise),
            // Strictly later than the token just checked, even within one millisecond.
            updatedAt: new Date(
              Math.max(Date.now(), product.updatedAt.getTime() + 1),
            ),
          },
        });
        break;
      }
      case "STOCK": {
        const stock = product.inventory;
        if (!stock && change.version === 1) {
          await tx.inventory.create({
            data: { productId: id, onHand: change.onHand },
          });
          break;
        }
        if (!stock || stock.version !== change.version) return stale;
        if (change.onHand < stock.reserved)
          return fail(
            409,
            `Stock cannot go below ${stock.reserved}: ${stock.reserved} are reserved for buyers.`,
          );
        await tx.inventory.update({
          where: { productId: id, version: change.version },
          data: { onHand: change.onHand, version: { increment: 1 } },
        });
        break;
      }
      case "COMPATIBILITY": {
        const link = await tx.productCompatibility.findUnique({
          where: {
            productId_variantId: { productId: id, variantId: change.variantId },
          },
        });
        const { expected } = change;
        if (
          link
            ? link.status !== expected?.status || link.notes !== expected.notes
            : expected !== null
        )
          return stale;
        if (
          change.status === "CONFIRMED" &&
          !(await tx.evVariant.count({
            where: {
              id: change.variantId,
              status: "PUBLISHED",
              model: { status: "PUBLISHED", brand: { status: "PUBLISHED" } },
            },
          }))
        )
          return fail(409, "That vehicle is not in the published catalogue.");
        const unconfirmed = change.status === "UNCONFIRMED";
        const claim = {
          status: change.status,
          notes: change.notes || null,
          validatedById: unconfirmed ? null : userId,
          validatedAt: unconfirmed ? null : new Date(),
        };
        await tx.productCompatibility.upsert({
          where: {
            productId_variantId: { productId: id, variantId: change.variantId },
          },
          create: { productId: id, variantId: change.variantId, ...claim },
          update: claim,
        });
        break;
      }
      case "ADD_PHOTO": {
        if ((await tx.productMedia.count({ where: { productId: id } })) >= 12)
          return fail(409, "A product can have at most 12 photos.");
        // Locked so a concurrent listing attach cannot claim the same upload.
        await tx.$queryRaw`SELECT id FROM media_assets WHERE id=${change.mediaAssetId}::uuid FOR UPDATE`;
        const asset = await tx.mediaAsset.findFirst({
          where: {
            id: change.mediaAssetId,
            ownerId: userId,
            status: "READY",
            listingMedia: { none: {} },
          },
        });
        if (!asset?.objectKey)
          return fail(409, "That upload is not ready. Upload the photo again.");
        const last = await tx.productMedia.aggregate({
          where: { productId: id },
          _max: { position: true },
        });
        await tx.productMedia.create({
          data: {
            productId: id,
            objectKey: asset.objectKey,
            alt: change.alt,
            position: (last._max.position ?? -1) + 1,
          },
        });
        break;
      }
      case "REMOVE_PHOTO": {
        const { count } = await tx.productMedia.deleteMany({
          where: { id: change.photoId, productId: id },
        });
        if (!count) return fail(404, "Photo not found");
        break;
      }
    }
    return { data: await this.view(tx, id) };
  }

  private async execute(
    tx: Tx,
    userId: string,
    command: Command,
  ): Promise<Outcome> {
    const isDemo = this.config.NODE_ENV !== "production";
    switch (command.kind) {
      case "list": {
        const [rows, categories] = await Promise.all([
          tx.product.findMany({
            where: command.cursor
              ? { id: { gt: command.cursor.toLowerCase() } }
              : {},
            orderBy: { id: "asc" },
            take: 21,
            include: { inventory: true },
          }),
          tx.productCategory.findMany({
            orderBy: { name: "asc" },
            take: 200,
            select: { id: true, name: true },
          }),
        ]);
        return {
          data: {
            items: rows.slice(0, 20).map((row) => ({
              id: row.id,
              sku: row.sku,
              name: row.name,
              pricePaise: row.pricePaise.toString(),
              active: row.active,
              available:
                (row.inventory?.onHand ?? 0) - (row.inventory?.reserved ?? 0),
            })),
            nextCursor: rows.length > 20 ? rows[19]!.id : null,
            categories,
          },
        };
      }
      case "get": {
        const id = command.id.toLowerCase();
        if (!(await tx.product.count({ where: { id } })))
          return fail(404, "Product not found");
        return { data: await this.view(tx, id) };
      }
      case "create": {
        const { id } = await tx.product.create({
          data: {
            ...command.fields,
            pricePaise: BigInt(command.fields.pricePaise),
            isDemo,
            inventory: { create: {} },
          },
        });
        return { data: await this.view(tx, id), resourceId: id };
      }
      case "change":
        return this.apply(tx, userId, command.id.toLowerCase(), command.change);
      case "variants": {
        const words = command.q.split(/\s+/).slice(0, 8);
        const match = (word: string) => {
          const contains = { contains: word, mode: "insensitive" as const };
          return {
            OR: [
              { name: contains },
              { model: { name: contains } },
              { model: { brand: { name: contains } } },
            ],
          };
        };
        const rows = await tx.evVariant.findMany({
          where: {
            status: "PUBLISHED",
            model: { status: "PUBLISHED", brand: { status: "PUBLISHED" } },
            AND: words.map(match),
          },
          orderBy: { id: "asc" },
          take: 20,
          include: { model: { include: { brand: true } } },
        });
        return {
          data: {
            items: rows.map((row) => ({ id: row.id, vehicle: vehicle(row) })),
          },
        };
      }
      case "category": {
        const row = await tx.productCategory.create({
          data: { ...command.input, isDemo },
          select: { id: true, name: true },
        });
        return { data: row, resourceId: row.id };
      }
    }
  }

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    const read = ["list", "get", "variants"].includes(command.kind);
    let userId: string | null = null;
    const event = (allowed: boolean, resourceId: string | null) => ({
      data: {
        actorUserId: userId,
        scope: "ACCOUNT" as const,
        scopeId: userId ?? resourceId ?? requestId,
        resourceId,
        action: read
          ? ("CATALOGUE_READ" as const)
          : ("CATALOGUE_WRITE" as const),
        outcome: allowed ? ("ALLOWED" as const) : ("DENIED" as const),
        requestId,
      },
    });
    const target = "id" in command ? command.id.toLowerCase() : null;
    try {
      const result = await this.db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: {
            authIssuer_authProviderId: {
              authIssuer: actor.issuer,
              authProviderId: actor.subject,
            },
          },
          include: {
            roles: {
              where: {
                active: true,
                scopeType: "GLOBAL",
                scopeId: null,
                role: "ADMIN",
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
          },
        });
        userId = user?.id ?? null;
        const outcome =
          !user || user.status !== "ACTIVE" || !user.roles.length
            ? fail(403, "Active admin permission required")
            : await this.execute(tx, user.id, command);
        const allowed = !("error" in outcome);
        await tx.auditEvent.create(
          event(
            allowed,
            ("resourceId" in outcome && outcome.resourceId) || target,
          ),
        );
        return outcome;
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      return { data: result.data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // A constraint failure aborts its transaction; denial evidence needs a fresh one.
      try {
        await this.db.auditEvent.create(event(false, target));
      } catch {
        throw new ServiceUnavailableException();
      }
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String(error.code)
          : "";
      if (code === "P2002")
        throw new HttpException(
          "That SKU, web address or photo is already in use.",
          409,
        );
      if (["P2003", "P2025", "P2034"].includes(code))
        throw new HttpException(
          "Something this refers to changed or does not exist. Reload and retry.",
          409,
        );
      reportError("product.admin_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
