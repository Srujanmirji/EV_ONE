import type { Prisma } from "./generated/client.js";
import type { DbClient } from "./index.js";

/** Record ids only: the audit output must carry no names or personal data. */
export interface ClaimViolation {
  /** "hidden-badge" is a note: the public read already hides the record. */
  rule:
    | "demo-published"
    | "unreviewed-listing"
    | "unsupported-badge"
    | "hidden-badge";
  model: string;
  id: string;
}

export async function findClaimViolations(
  tx: Prisma.TransactionClient,
): Promise<ClaimViolation[]> {
  await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  // A badge's signature and signed contents are not checked here: the public
  // read does that and hides the badge.
  return tx.$queryRaw<ClaimViolation[]>`
    SELECT 'demo-published' AS rule, 'Brand' AS model, id::text FROM brands WHERE is_demo AND status = 'PUBLISHED'
    UNION ALL SELECT 'demo-published', 'EvModel', id::text FROM ev_models WHERE is_demo AND status = 'PUBLISHED'
    UNION ALL SELECT 'demo-published', 'EvVariant', id::text FROM ev_variants WHERE is_demo AND status = 'PUBLISHED'
    UNION ALL SELECT 'demo-published', 'Listing', id::text FROM listings WHERE is_demo AND status = 'PUBLISHED'
    UNION ALL SELECT 'demo-published', 'DealerOrg', id::text FROM dealer_orgs WHERE is_demo AND status = 'APPROVED'
    UNION ALL SELECT 'demo-published', 'Product', id::text FROM products WHERE is_demo AND active
    UNION ALL SELECT 'demo-published', 'ProductCategory', c.id::text FROM product_categories c
      WHERE c.is_demo AND EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id AND p.active)
    UNION ALL SELECT 'demo-published', 'Article', id::text FROM articles WHERE is_demo AND status = 'PUBLISHED'
    -- Publishing raises the version by one after the review.
    UNION ALL SELECT 'unreviewed-listing', 'Listing', l.id::text FROM listings l
      WHERE l.status = 'PUBLISHED' AND NOT EXISTS (
        SELECT 1 FROM listing_reviews r
        WHERE r.listing_id = l.id AND r.decision = 'APPROVE' AND r.listing_version = l.version - 1)
    -- Expiry and a suspended partner are routine, and a revocation is final.
    UNION ALL SELECT CASE WHEN v.approver_id IS NULL OR v.approved_at IS NULL OR p.id IS NULL
        OR v.variant_id IS DISTINCT FROM l.variant_id OR v.year IS DISTINCT FROM l.year
        THEN 'unsupported-badge' ELSE 'hidden-badge' END,
      'ListingVerification', v.id::text FROM listing_verifications v
      JOIN listings l ON l.id = v.listing_id
      LEFT JOIN inspection_partners p ON p.id = v.partner_id
      WHERE v.status = 'APPROVED' AND l.status = 'PUBLISHED' AND (
        v.expires_at <= now() OR v.approver_id IS NULL OR v.approved_at IS NULL
        OR p.status IS DISTINCT FROM 'ACTIVE'
        OR v.variant_id IS DISTINCT FROM l.variant_id OR v.year IS DISTINCT FROM l.year)`;
}

export function auditClaims(db: DbClient): Promise<ClaimViolation[]> {
  return db.$transaction((tx) => findClaimViolations(tx));
}

/** Prints the findings and returns the process exit code. */
export function reportClaims(
  findings: ClaimViolation[],
  print: (line: string) => void,
): 0 | 1 {
  let violations = 0;
  for (const { rule, model, id } of findings) {
    const note = rule === "hidden-badge";
    if (!note) violations++;
    print(`${note ? "note " : ""}${rule} ${model} ${id}`);
  }
  print(`Claims audit: ${violations} violation(s).`);
  return violations ? 1 : 0;
}
