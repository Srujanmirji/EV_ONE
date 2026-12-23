import { dealerGateway } from "@/lib/dealer/gateway";

export const dynamic = "force-dynamic";

const id = "[a-fA-F0-9-]{36}";
const gateway = dealerGateway("dealer", {
  GET: new RegExp(`^(?:me|${id}/(?:inventory|enquiries|team))$`),
  POST: new RegExp(
    `^(?:applications|invites/accept|${id}/(?:invites|invites/${id}/revoke|members/${id}/remove|(?:inventory|enquiries)/${id}/status))$`,
  ),
});

export { gateway as GET, gateway as POST };
