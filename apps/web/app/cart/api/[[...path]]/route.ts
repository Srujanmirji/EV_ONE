import type { NextRequest } from "next/server";
import { cartEnabled } from "@/lib/cart/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const item = /^items\/[a-fA-F0-9-]{36}$/;
const allowed: Record<string, RegExp> = { GET: /^$/, PUT: item, DELETE: item };

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (!cartEnabled() || !allowed[req.method]?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `cart${path ? `/${path}` : ""}`);
}

export { gateway as GET, gateway as PUT, gateway as DELETE };
