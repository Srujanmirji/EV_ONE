import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";
import { createDbClient } from "../src/index.js";

// Raw SQL throughout: these prove the database's own rules.
const url = process.env.DATABASE_URL;
if (!url)
  throw new Error("Schema tests require a migrated disposable DATABASE_URL");
const db = createDbClient(url);
let author: string;
let editor: string;
let listing: string;
const sql = (text: string, ...values: unknown[]) =>
  db.$executeRawUnsafe(text, ...values);
const rows = <T>(text: string, ...values: unknown[]) =>
  db.$queryRawUnsafe<T[]>(text, ...values);

async function user() {
  return (
    await db.user.create({
      data: {
        authIssuer: "https://schema-db.clerk.accounts.dev",
        authProviderId: `synthetic-${randomUUID()}`,
        status: "ACTIVE",
        roles: { create: { role: "USER", scopeType: "GLOBAL" } },
      },
    })
  ).id;
}
beforeAll(async () => {
  author = await user();
  editor = await user();
  listing = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${author},true),set_config('evone.request_id',${randomUUID()},true)`;
    const row = await tx.listing.create({
      data: { sellerUserId: author, slug: `demo-${randomUUID()}` },
    });
    return row.id;
  });
});
afterAll(async () => {
  await db.$disconnect();
});

it("has the new audit actions and the audit time index", async () => {
  const [found] = await rows<{ labels: string[] }>(
    `SELECT enum_range(NULL::"AuditAction")::text[] AS labels`,
  );
  expect(found!.labels).toEqual(
    expect.arrayContaining([
      "LISTING_TAKE_DOWN",
      "LISTING_REPORT_READ",
      "LISTING_REPORT_DECIDE",
      "ACCOUNT_SUSPEND",
      "ACCOUNT_REACTIVATE",
      "DEALER_INVITE_CREATE",
      "DEALER_INVITE_REVOKE",
      "DEALER_MEMBER_REMOVE",
      "DEALER_LEAD_UPDATE",
      "AUDIT_READ",
      "ORDER_REVIEW_RESOLVE",
    ]),
  );
  expect(
    await rows(
      "SELECT 1 FROM pg_indexes WHERE indexname='audit_events_created_at_id_idx'",
    ),
  ).toHaveLength(1);
});

it("allows one open report per reporter and listing", async () => {
  const report = (reporter: string) =>
    sql(
      `INSERT INTO listing_reports (id, listing_id, reporter_id, category, note)
       VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'SCAM_OR_FRAUD', 'DEMO note')`,
      listing,
      reporter,
    );
  await report(editor);
  await expect(report(editor)).rejects.toThrow(/unique|duplicate/i);
  await report(author);
  await sql(
    "UPDATE listing_reports SET status='DISMISSED' WHERE reporter_id=$1::uuid",
    editor,
  );
  await report(editor);
});

it("keeps listing declarations append-only and one per version", async () => {
  const declare = () =>
    sql(
      `INSERT INTO listing_declarations (listing_id, listing_version, declaration_version, declared_by_id)
       VALUES ($1::uuid, 1, 'demo-v1', $2::uuid)`,
      listing,
      author,
    );
  await declare();
  await expect(declare()).rejects.toThrow(/unique|duplicate/i);
  for (const statement of [
    "UPDATE listing_declarations SET declaration_version='demo-v2'",
    "DELETE FROM listing_declarations",
    "TRUNCATE listing_declarations",
  ])
    await expect(sql(statement)).rejects.toThrow(/append-only|immutable/i);
});

it("publishes a correction note only with the applied correction", async () => {
  const id = randomUUID();
  const slug = `demo-${id}`;
  const document = (body: string) =>
    JSON.stringify({ slug, body, citations: ["https://example.com/demo"] });
  await sql(
    `INSERT INTO articles (id, owner_id, slug, document, status, reviewer_id, reviewed_at, published_at, updated_at)
     VALUES ($1::uuid, $2::uuid, $3, $4::jsonb, 'PUBLISHED', $5::uuid, now(), now(), now())`,
    id,
    author,
    slug,
    document("original"),
    editor,
  );
  const update = (set: string, ...values: unknown[]) =>
    sql(`UPDATE articles SET ${set} WHERE id=$1::uuid`, id, ...values);
  await expect(update("correction_note='DEMO orphan note'")).rejects.toThrow(
    /articles_correction_notes/,
  );
  await expect(update("corrected_note='DEMO unearned'")).rejects.toThrow(
    /correction note/i,
  );
  const pend = (body: string, note: string) =>
    update(
      "correction=$2::jsonb, correction_status='IN_REVIEW', correction_note=$3",
      document(body),
      note,
    );
  const apply = (note: string) =>
    update(
      `document=correction, correction=NULL, correction_status=NULL, correction_note=NULL,
       corrected_at=clock_timestamp(), corrected_note=$2`,
      note,
    );
  await pend("corrected", "DEMO fixed a figure");
  await expect(apply("DEMO swapped note")).rejects.toThrow(/correction note/i);
  await apply("DEMO fixed a figure");
  for (const set of [
    "corrected_note='DEMO rewritten'",
    "corrected_note=NULL",
    "corrected_at=NULL, corrected_note=NULL",
  ])
    await expect(update(set)).rejects.toThrow(/correction note/i);
  const unpublish = `status='DRAFT', reviewer_id=NULL, reviewed_at=NULL, published_at=NULL, corrected_at=NULL`;
  await expect(update(unpublish)).rejects.toThrow(/articles_correction_notes/);
  await update(`${unpublish}, corrected_note=NULL`);
});

it("never changes the consent text a person agreed to, or backfills it", async () => {
  const lead = randomUUID();
  await sql(
    "INSERT INTO finance_leads (id, user_id, purpose) VALUES ($1::uuid, $2::uuid, 'LOAN')",
    lead,
    author,
  );
  const consent = async (text: string | null) => {
    const partner = randomUUID();
    const id = randomUUID();
    await sql(
      `INSERT INTO finance_partners (id, name, adapter, purposes) VALUES ($1::uuid, 'DEMO Partner', 'demo', '{LOAN}')`,
      partner,
    );
    await sql(
      `INSERT INTO finance_consents (id, lead_id, purpose, partner_id, consent_version, consent_text)
       VALUES ($1::uuid, $2::uuid, 'LOAN', $3::uuid, 'demo-v1', $4)`,
      id,
      lead,
      partner,
      text,
    );
    return id;
  };
  for (const text of ["DEMO consent wording", null]) {
    const id = await consent(text);
    await expect(
      sql(
        "UPDATE finance_consents SET consent_text='DEMO other' WHERE id=$1::uuid",
        id,
      ),
    ).rejects.toThrow(/immutable/i);
    await sql("UPDATE finance_consents SET attempts=1 WHERE id=$1::uuid", id);
  }
});

it("records each provider payment, review flag and refund key once", async () => {
  const order = async () => {
    const id = randomUUID();
    await sql(
      `INSERT INTO orders (id, user_id, subtotal_paise, shipping_paise, tax_included_paise, total_paise, rules_version, address, expires_at)
       VALUES ($1::uuid, $2::uuid, 100, 0, 0, 100, 'demo', '{}', now())`,
      id,
      author,
    );
    return id;
  };
  const first = await order();
  const second = await order();
  const payment = randomUUID();
  const pay = (id: string, orderId: string, providerId: string) =>
    sql(
      `INSERT INTO order_payments (id, order_id, provider_payment_id, amount_paise, currency, kind)
       VALUES ($1::uuid, $2::uuid, $3, 100, 'INR', 'ORDER')`,
      id,
      orderId,
      providerId,
    );
  await pay(payment, first, `pay_demo_${payment}`);
  await expect(
    pay(randomUUID(), second, `pay_demo_${payment}`),
  ).rejects.toThrow(/unique|duplicate/i);

  const flag = (set: string) =>
    sql(
      `INSERT INTO order_review_flags (id, order_id, payment_id, reason, resolved_by_id, resolved_at, resolution_note)
       VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'EXTRA_PAYMENT', ${set})`,
      first,
      payment,
    );
  await flag("NULL, NULL, NULL");
  await flag(`'${editor}', now(), 'DEMO resolved'`);
  for (const partial of [
    `'${editor}', NULL, NULL`,
    "NULL, now(), NULL",
    `'${editor}', now(), NULL`,
  ])
    await expect(flag(partial)).rejects.toThrow(
      /order_review_flags_resolution/,
    );

  const refund = (
    orderId: string,
    requester: string,
    key: string | null,
    paymentId: string | null = null,
  ) =>
    sql(
      `INSERT INTO refunds (id, order_id, amount_paise, reason, requested_by, idempotency_key, payment_id)
       VALUES (gen_random_uuid(), $1::uuid, 10, 'DEMO refund', $2::uuid, $3::uuid, $4::uuid)`,
      orderId,
      requester,
      key,
      paymentId,
    );
  const key = randomUUID();
  await refund(first, author, key, payment);
  await expect(refund(first, author, key)).rejects.toThrow(/unique|duplicate/i);
  await refund(first, editor, key);
  await refund(first, author, null);
  await refund(first, author, null);
  // A refund or flag cannot point at another order's payment.
  await expect(refund(second, author, null, payment)).rejects.toThrow(
    /foreign key/i,
  );
});
