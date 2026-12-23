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

type Kind = "ENQUIRY" | "LISTING_REVIEW";
interface Due {
  kind: Kind;
  refId: string;
}

/**
 * The database is the outbox: enquiries and listing reviews are the events and
 * email_notices records what was sent. Nothing about them passes through Redis.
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

/** Read at send time. Nothing about the buyer goes into the mail. */
async function compose(db: DbClient, kind: Kind, id: string) {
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
  return address(
    db,
    row.listing.seller,
    row.listing,
    row.decision === "APPROVE"
      ? {
          subject: "Your EVONE listing was approved",
          text: `Your EVONE listing ${row.listingId} was approved.`,
        }
      : {
          subject: "Your EVONE listing needs changes",
          text: `Your EVONE listing ${row.listingId} was not approved.\n\nReason: ${row.reason}\n\nSign in to EVONE and open your listing to change it.`,
        },
  );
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
