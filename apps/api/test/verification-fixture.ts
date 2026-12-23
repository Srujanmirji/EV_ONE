import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

export const partnerKeys = generateKeyPairSync("ed25519");
export const partnerPublicKey = partnerKeys.publicKey
  .export({ type: "spki", format: "der" })
  .toString("base64");

/** What a partner sends for one publication of a listing. */
export function signedReport(
  listing: {
    id: string;
    variantId: string | null;
    year: number | null;
    publishedAt: Date | null;
  },
  partnerId: string,
  overrides: Record<string, unknown> = {},
) {
  const reportPayload = JSON.stringify({
    v: 1,
    reportId: randomUUID(),
    partnerId,
    publishedAt: listing.publishedAt?.toISOString(),
    listingId: listing.id,
    variantId: listing.variantId,
    year: listing.year,
    method: "DEMO capacity discharge test",
    inspectedOn: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  });
  return {
    reportPayload,
    reportSignature: sign(
      null,
      Buffer.from(reportPayload),
      partnerKeys.privateKey,
    ).toString("base64"),
    evidenceRef: "private/DEMO-report",
  };
}
