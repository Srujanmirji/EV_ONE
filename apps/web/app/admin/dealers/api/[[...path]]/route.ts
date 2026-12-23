import { dealerGateway } from "@/lib/dealer/gateway";

export const dynamic = "force-dynamic";

const gateway = dealerGateway("admin/dealers", {
  GET: /^$/,
  POST: /^[a-fA-F0-9-]{36}\/decision$/,
});

export { gateway as GET, gateway as POST };
