import { orderGateway } from "@/lib/checkout/gateway";

export const dynamic = "force-dynamic";

const id = "[a-fA-F0-9-]{36}";
const gateway = orderGateway("", {
  GET: new RegExp(`^orders(/${id})?$`),
  POST: new RegExp(
    `^(checkout/quote|checkout/orders/${id}/pay|orders/${id}/cancel)$`,
  ),
});

export { gateway as GET, gateway as POST };
