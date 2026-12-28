import type { DbClient } from "@evone/db";
import { reportError } from "../observability/telemetry.js";
import type { SendNotice } from "./sender.js";
import { verifiedEmail } from "./verified-email.js";

export const NOTICE_SWEEP_EVENT = "notices.sweep.v1";
export const NOTICE_SWEEP_EVERY_MS = 60_000;
/** Waits of 1, 2, 4 ... 128 minutes: a little over four hours of SMTP outage. */
const MAX_ATTEMPTS = 8;
/** Older events are never mailed, so switching notices on sends no backlog. */
const WINDOW_HOURS = 24;
const BATCH = 50;

type OrderKind = "ORDER_PAID" | "ORDER_CANCELLED" | "ORDER_REFUND";
type Kind = "ENQUIRY" | "LISTING_REVIEW" | OrderKind;
interface Due {
  kind: Kind;
  refId: string;
}

/**
 * The database is the outbox: enquiries, listing reviews, orders and refunds are
 * the events and email_notices records what was sent. Nothing about them passes through Redis.
 * Delivery is at least once: a crash between sending and marking sends again.
 */
export async function sweepNotices(db: DbClient, send: SendNotice) {
  const due = await db.$queryRaw<Due[]>`
    SELECT e.kind, e.ref_id AS "refId"
    FROM (
      SELECT 'ENQUIRY' AS kind, id AS ref_id, created_at FROM enquiries
      WHERE status IN ('NEW', 'NOTIFIED', 'ACKNOWLEDGED')
      UNION ALL
      SELECT 'LISTING_REVIEW', id, created_at FROM listing_reviews
      UNION ALL
      SELECT 'ORDER_PAID', id, paid_at FROM orders
      WHERE paid_at IS NOT NULL
      UNION ALL
      SELECT 'ORDER_CANCELLED', id, cancelled_at FROM orders
      WHERE cancelled_at IS NOT NULL AND provider_order_id IS NOT NULL
      UNION ALL
      SELECT 'ORDER_REFUND', id, processed_at FROM refunds
      WHERE status = 'PROCESSED'
    ) e
    LEFT JOIN email_notices n ON n.kind = e.kind AND n.ref_id = e.ref_id
    WHERE e.created_at > now() - make_interval(hours => ${WINDOW_HOURS}::int)
      AND (n.ref_id IS NULL OR (n.sent_at IS NULL
        AND n.attempts < ${MAX_ATTEMPTS} AND n.next_attempt_at <= now()))
    ORDER BY e.created_at
    LIMIT ${BATCH}`;
  let sent = 0;
  for (const item of due) if (await deliver(db, send, item)) sent++;
  return { sent };
}

async function deliver(db: DbClient, send: SendNotice, { kind, refId }: Due) {
  await db.emailNotice.createMany({
    data: [{ kind, refId }],
    skipDuplicates: true,
  });
  // One statement claims the notice, so two workers cannot both send it.
  const claimed = await db.$executeRaw`
    UPDATE email_notices
    SET attempts = attempts + 1,
        next_attempt_at = now() + make_interval(mins => (2 ^ attempts)::int)
    WHERE kind = ${kind} AND ref_id = ${refId}::uuid AND sent_at IS NULL
      AND attempts < ${MAX_ATTEMPTS} AND next_attempt_at <= now()`;
  if (!claimed) return false;
  try {
    const mail = await compose(db, kind, refId);
    if (!mail) throw new Error();
    await send({ ...mail, id: `${kind.toLowerCase()}-${refId}` });
  } catch {
    reportError("notice.delivery_failed", { eventId: refId });
    return false;
  }
  await db.emailNotice.update({
    where: { kind_refId: { kind, refId } },
    data: { sentAt: new Date() },
  });
  if (kind === "ENQUIRY")
    await db.enquiry.updateMany({
      where: { id: refId, status: "NEW" },
      data: { status: "NOTIFIED" },
    });
  return true;
}

const account = {
  select: { authIssuer: true, authProviderId: true, status: true },
} as const;
const listing = {
  select: {
    dealerId: true,
    dealerMembership: {
      select: { active: true, dealer: { select: { status: true } } },
    },
  },
} as const;
type Listing = {
  dealerId: string | null;
  dealerMembership: { active: boolean; dealer: { status: string } } | null;
};

const money = (paise: bigint, currency = "INR") =>
  `${currency} ${paise / 100n}.${String(paise % 100n).padStart(2, "0")}`;

/** To the buyer. No address, items or payment details in the mail. */
async function composeOrder(db: DbClient, kind: OrderKind, id: string) {
  const refund =
    kind === "ORDER_REFUND"
      ? await db.refund.findUniqueOrThrow({
          where: { id },
          select: {
            orderId: true,
            amountPaise: true,
            payment: { select: { currency: true } },
          },
        })
      : null;
  const order = await db.order.findUniqueOrThrow({
    where: { id: refund?.orderId ?? id },
    select: { id: true, totalPaise: true, user: account },
  });
  if (order.user.status !== "ACTIVE") return null;
  const to = await verifiedEmail(db, order.user);
  if (!to) return null;
  const [subject, line] = {
    ORDER_PAID: [
      "Your EVONE payment was received",
      `We received ${money(order.totalPaise)} for order ${order.id}.`,
    ],
    ORDER_CANCELLED: [
      "Your EVONE order was cancelled",
      `Order ${order.id} was cancelled.`,
    ],
    ORDER_REFUND: [
      "Your EVONE refund was processed",
      `A refund of ${money(refund?.amountPaise ?? 0n, refund?.payment?.currency)} for order ${order.id} was processed.`,
    ],
  }[kind] as [string, string];
  return {
    to,
    subject,
    text: `${line}\n\nSign in to EVONE to see your orders.`,
  };
}

/** Read at send time. Nothing about another person goes into the mail. */
async function compose(db: DbClient, kind: Kind, id: string) {
  if (kind !== "ENQUIRY" && kind !== "LISTING_REVIEW")
    return composeOrder(db, kind, id);
  if (kind === "ENQUIRY") {
    const row = await db.enquiry.findUniqueOrThrow({
      where: { id },
      select: { listingId: true, seller: account, listing },
    });
    return address(db, row.seller, row.listing, {
      subject: "You have a new EVONE enquiry",
      text: `You have a new enquiry on your EVONE listing ${row.listingId}.\n\nSign in to EVONE and open Buyer enquiries to read it.`,
    });
  }
  const row = await db.listingReview.findUniqueOrThrow({
    where: { id },
    select: {
      listingId: true,
      decision: true,
      reason: true,
      listing: { select: { ...listing.select, seller: account } },
    },
  });
  const [subject, text] = {
    APPROVE: [
      "Your EVONE listing was approved",
      `Your EVONE listing ${row.listingId} was approved.`,
    ],
    REJECT: [
      "Your EVONE listing needs changes",
      `Your EVONE listing ${row.listingId} was not approved.\n\nReason: ${row.reason}\n\nSign in to EVONE and open your listing to change it.`,
    ],
    TAKE_DOWN: [
      "Your EVONE listing was taken down",
      `EVONE staff took down your listing ${row.listingId}. Buyers can no longer see it.\n\nReason: ${row.reason}`,
    ],
  }[row.decision] as [string, string];
  return address(db, row.listing.seller, row.listing, { subject, text });
}

async function address(
  db: DbClient,
  seller: { authIssuer: string; authProviderId: string; status: string },
  { dealerId, dealerMembership: member }: Listing,
  mail: { subject: string; text: string },
) {
  if (seller.status !== "ACTIVE") return null;
  // Former or suspended dealer staff lose the dealer's mail, as in the inbox.
  if (dealerId && !(member?.active && member.dealer.status === "APPROVED"))
    return null;
  const to = await verifiedEmail(db, seller);
  return to ? { to, ...mail } : null;
}
