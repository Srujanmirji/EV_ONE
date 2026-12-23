import type { DbClient } from "@evone/db";

type Tx = Pick<DbClient, "dealerMember">;

/** The one rule for acting for a dealer: active member of an approved dealer. */
export function dealerMembership(tx: Tx, userId: string, dealerId: string) {
  return tx.dealerMember.findFirst({
    where: {
      userId,
      dealerId: dealerId.toLowerCase(),
      active: true,
      dealer: { status: "APPROVED" },
    },
    select: { role: true },
  });
}
