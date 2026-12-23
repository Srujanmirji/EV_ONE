import type { NextRequest } from "next/server";
import { sellEnabled } from "@/lib/sell/config";
import { dealersEnabled } from "@/lib/dealer/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";
export const dynamic = "force-dynamic";
async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  if (!sellEnabled())
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  const path = (await params).path?.join("/") ?? "";
  const allowed =
    /^(?:seller\/listings|listings(?:\/[a-fA-F0-9-]{36}(?:\/submit|\/status|\/media(?:\/[a-fA-F0-9-]{36})?)?)?|media\/(?:presign|[a-fA-F0-9-]{36}\/(?:complete|read-url))|brands(?:\/[a-z0-9-]+\/models\/[a-z0-9-]+)?|models)$/;
  // The "Sell as" choice; nothing else of the dealer API is reachable here.
  const dealerList =
    req.method === "GET" && path === "dealer/me" && dealersEnabled();
  if (!dealerList && !allowed.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, path);
}
export { gateway as GET, gateway as POST, gateway as PATCH, gateway as DELETE };
