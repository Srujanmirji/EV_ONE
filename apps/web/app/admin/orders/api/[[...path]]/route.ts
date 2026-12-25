import { orderGateway } from "@/lib/checkout/gateway";

export const dynamic = "force-dynamic";

const id = "[a-fA-F0-9-]{36}";
const gateway = orderGateway("admin/", {
  GET: /^orders$/,
  POST: new RegExp(
    `^(orders/${id}/(reconcile|cancel|refunds)|refunds/${id}/decision)$`,
  ),
});

export { gateway as GET, gateway as POST };
