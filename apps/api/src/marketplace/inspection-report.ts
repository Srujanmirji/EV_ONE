import { createPublicKey, verify } from "node:crypto";
import { z } from "zod";

const MAX_VALIDITY_MS = 366 * 86_400_000;

const Report = z.strictObject({
  v: z.literal(1),
  reportId: z.string().min(1).max(160),
  partnerId: z.uuid(),
  // Ties the report to one publication: a relisted car needs a new inspection.
  publishedAt: z.iso.datetime(),
  listingId: z.uuid(),
  variantId: z.uuid(),
  year: z.int(),
  method: z.string(),
  inspectedOn: z.iso.date(),
  expiresAt: z.iso.datetime(),
});

export interface VerificationRow {
  variantId: string;
  year: number;
  method: string;
  inspectedOn: Date;
  expiresAt: Date;
  reportPayload: string | null;
  reportSignature: string | null;
  partner: {
    id: string;
    name: string;
    publicKey: string;
    status: string;
  } | null;
}

function signatureValid(payload: string, signature: string, key: string) {
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(key, "base64"),
      format: "der",
      type: "spki",
    });
    return (
      publicKey.asymmetricKeyType === "ed25519" &&
      verify(
        null,
        Buffer.from(payload),
        publicKey,
        Buffer.from(signature, "base64"),
      )
    );
  } catch {
    return false; // A malformed stored key must hide the badge, not break the page.
  }
}

export function parseReport(payload: string) {
  try {
    return Report.safeParse(JSON.parse(payload)).data;
  } catch {
    return undefined;
  }
}

/** The issuing partner's name, only if it signed exactly what the row claims. */
export function verifiedIssuer(
  listing: { id: string; publishedAt: Date | null },
  row: VerificationRow,
) {
  const { partner, reportPayload, reportSignature } = row;
  if (partner?.status !== "ACTIVE" || !reportPayload || !reportSignature)
    return null;
  if (!signatureValid(reportPayload, reportSignature, partner.publicKey))
    return null;
  const report = parseReport(reportPayload);
  if (
    !report ||
    report.partnerId !== partner.id ||
    report.listingId !== listing.id ||
    Date.parse(report.publishedAt) !== listing.publishedAt?.getTime() ||
    report.variantId !== row.variantId ||
    report.year !== row.year ||
    report.method !== row.method ||
    report.inspectedOn !== row.inspectedOn.toISOString().slice(0, 10) ||
    Date.parse(report.expiresAt) !== row.expiresAt.getTime() ||
    row.expiresAt.getTime() - row.inspectedOn.getTime() > MAX_VALIDITY_MS
  )
    return null;
  return partner.name;
}
