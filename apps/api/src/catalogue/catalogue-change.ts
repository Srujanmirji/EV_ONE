/** Corrections and variant archiving for already published vehicles (EV-022). */
import { CatalogueDocument, SpecField } from "@evone/contracts";
import type { CatalogueDraftCreate } from "@evone/contracts";
import type { Prisma } from "@evone/db";
import { toSpecs } from "./catalogue.mapper.js";

type Tx = Prisma.TransactionClient;
type Variant = CatalogueDocument["variants"][number];
interface Change {
  kind: "NEW" | "CORRECTION" | "ARCHIVE_VARIANT";
  modelId: string | null;
  variantId: string | null;
  baseDocument: unknown;
}

const NOT_PUBLISHED = "That variant is not published.";
export const IDENTITY_FIXED =
  "A correction cannot change the brand, web addresses or list of variants.";

/** What the public can see: published, and never demo data in production. */
const shown = (includeDemo: boolean) => ({
  status: "PUBLISHED" as const,
  ...(includeDemo ? {} : { isDemo: false }),
});

/**
 * The published record in editor form, or null if the editor cannot express it.
 * Availability and release date have no reviewed source, so they are never read.
 */
async function liveDocument(
  tx: Tx,
  modelId: string,
  includeDemo: boolean,
  variantSlug?: string,
): Promise<CatalogueDocument | null> {
  const published = shown(includeDemo);
  const model = await tx.evModel.findFirst({
    where: { id: modelId, ...published, brand: published },
    include: {
      brand: true,
      variants: {
        where: {
          ...published,
          ...(variantSlug ? { slug: variantSlug } : {}),
        },
        orderBy: { slug: "asc" },
        include: {
          sources: {
            where: { reviewedAt: { not: null } },
            orderBy: [{ reviewedAt: "desc" }, { id: "desc" }],
          },
        },
      },
    },
  });
  if (!model) return null;
  const parsed = CatalogueDocument.safeParse({
    brand: { name: model.brand.name, slug: model.brand.slug },
    model: {
      name: model.name,
      slug: model.slug,
      vehicleType: model.vehicleType,
      availability: "UNKNOWN",
      releaseDate: null,
    },
    variants: model.variants.map((variant) => ({
      name: variant.name,
      slug: variant.slug,
      specs: toSpecs(variant),
      // The newest reviewed citation for each specification.
      sources: SpecField.options.flatMap((fieldName) => {
        const source = variant.sources.find((s) => s.fieldName === fieldName);
        if (!source) return [];
        const { valueText, sourceUrl, sourceKind, effectiveAt } = source;
        return [
          {
            fieldName,
            valueText,
            sourceUrl,
            sourceKind,
            effectiveAt: effectiveAt?.toISOString().slice(0, 10) ?? null,
          },
        ];
      }),
    })),
  });
  return parsed.success ? parsed.data : null;
}

/** Compares two documents, ignoring jsonb key order and citation order. */
function sameDocument(a: unknown, b: unknown): boolean {
  const text = (value: unknown) => {
    const document = CatalogueDocument.parse(value);
    return JSON.stringify({
      ...document,
      variants: document.variants.map((variant) => ({
        ...variant,
        sources: variant.sources.toSorted((x, y) =>
          x.fieldName.localeCompare(y.fieldName),
        ),
      })),
    });
  };
  return text(a) === text(b);
}

/** Brand, web addresses and the list of variants are fixed for a correction. */
export function identityChanged(base: unknown, next: CatalogueDocument) {
  const identity = ({ brand, model, variants }: CatalogueDocument) =>
    JSON.stringify([
      brand.name,
      brand.slug,
      model.slug,
      variants.map((variant) => variant.slug),
    ]);
  return identity(CatalogueDocument.parse(base)) !== identity(next);
}

/** The columns of a new proposal, after checking who may change what. */
export async function proposeChange(
  tx: Tx,
  input: Extract<CatalogueDraftCreate, { change: string }>,
  user: { id: string; admin: boolean },
  includeDemo: boolean,
) {
  const published = shown(includeDemo);
  const model = await tx.evModel.findFirst({
    where: { id: input.modelId, ...published, brand: published },
    select: { id: true },
  });
  // An editor may change only what they themselves got published.
  if (
    !model ||
    (!user.admin &&
      !(await tx.catalogueDraft.count({
        where: { ownerId: user.id, modelId: model.id, status: "PUBLISHED" },
      })))
  )
    return { error: { status: 404, message: "Published vehicle not found" } };
  let variantId: string | undefined, variantSlug: string | undefined;
  if (input.change === "ARCHIVE_VARIANT") {
    variantSlug = input.variantSlug;
    const variant = await tx.evVariant.findFirst({
      where: { modelId: model.id, slug: variantSlug, ...published },
      select: { id: true },
    });
    if (!variant) return { error: { status: 409, message: NOT_PUBLISHED } };
    variantId = variant.id;
  }
  const document = await liveDocument(tx, model.id, includeDemo, variantSlug);
  if (!document)
    return {
      error: { status: 409, message: "This vehicle cannot be corrected here." },
    };
  return {
    data: {
      kind: input.change,
      modelId: model.id,
      changeNote: input.note,
      document,
      ...(variantId ? { variantId } : { baseDocument: document }),
    },
  };
}

/**
 * Holds off listing submissions and other approvals until commit. Variants
 * first: the listing guards lock variant before model.
 */
export async function lockModel(tx: Tx, modelId: string) {
  await tx.$queryRaw`SELECT id FROM ev_variants WHERE model_id = ${modelId}::uuid ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM ev_models WHERE id = ${modelId}::uuid FOR UPDATE`;
}

/** Why a correction or archive cannot go ahead, or null. */
export async function changeProblem(
  tx: Tx,
  change: Change,
  document: CatalogueDocument,
  includeDemo: boolean,
): Promise<string | null> {
  const modelId = change.modelId!;
  if (change.kind === "ARCHIVE_VARIANT") {
    const published = shown(includeDemo);
    const variant = await tx.evVariant.findFirst({
      where: {
        id: change.variantId!,
        // The row's model is the one locked and recorded.
        modelId,
        ...published,
        model: { ...published, brand: published },
      },
      select: { id: true, slug: true },
    });
    if (!variant) return NOT_PUBLISHED;
    // The reviewer saw the snapshot taken when the request was made.
    const live = await liveDocument(tx, modelId, includeDemo, variant.slug);
    if (!live || !sameDocument(document, live))
      return "The published vehicle changed after this archive request started. Start a new archive request.";
    const listings = await tx.listing.count({
      where: {
        variantId: variant.id,
        status: { in: ["PUBLISHED", "PENDING_REVIEW"] },
      },
    });
    if (!listings) return null;
    const subject =
      listings === 1
        ? "1 used listing still uses this variant. It"
        : `${listings} used listings still use this variant. They`;
    return `${subject} must be sold, withdrawn or rejected first.`;
  }
  // Saving refuses this too; a document written directly must not get through.
  if (identityChanged(change.baseDocument, document)) return IDENTITY_FIXED;
  if (sameDocument(change.baseDocument, document))
    return "Change something before submitting this correction.";
  const live = await liveDocument(tx, modelId, includeDemo);
  if (!live || !sameDocument(change.baseDocument, live))
    return "The published vehicle changed after this correction started. Start a new correction.";
  // Every listing update rechecks its preferred type against the model's.
  if (
    document.model.vehicleType !== live.model.vehicleType &&
    (await tx.listing.count({
      where: { preferredVehicleType: { not: null }, variant: { modelId } },
    }))
  )
    return "The vehicle type cannot change while a used listing states a preferred type on this model.";
  return null;
}

export function variantColumns(variant: Variant) {
  const { claimedRange, ...specs } = variant.specs;
  return {
    name: variant.name,
    ...specs,
    claimedRangeKm: claimedRange?.km ?? null,
    rangeStandard: claimedRange?.standard ?? null,
  };
}

export async function createSources(
  tx: Tx,
  variantId: string,
  sources: Variant["sources"],
  reviewerId: string,
  reviewedAt: Date,
) {
  for (const source of sources)
    await tx.specSource.create({
      data: {
        variantId,
        ...source,
        effectiveAt: source.effectiveAt ? new Date(source.effectiveAt) : null,
        reviewerId,
        reviewedAt,
      },
    });
}

/** Writes an approved change. Variants keep their ids, which listings hold. */
export async function applyChange(
  tx: Tx,
  change: Change,
  document: CatalogueDocument,
  reviewerId: string,
  reviewedAt: Date,
) {
  const modelId = change.modelId!;
  if (change.kind === "ARCHIVE_VARIANT") {
    await tx.evVariant.update({
      where: { id: change.variantId! },
      data: { status: "ARCHIVED" },
    });
    return;
  }
  const { name, vehicleType } = document.model;
  await tx.evModel.update({
    where: { id: modelId },
    data: { name, vehicleType },
  });
  for (const variant of document.variants) {
    const { id } = await tx.evVariant.update({
      where: { modelId_slug: { modelId, slug: variant.slug } },
      data: variantColumns(variant),
    });
    await tx.specSource.deleteMany({ where: { variantId: id } });
    await createSources(tx, id, variant.sources, reviewerId, reviewedAt);
  }
}
