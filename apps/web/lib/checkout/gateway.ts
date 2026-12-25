import type { NextRequest } from "next/server";
import { forwardPrivateJson } from "@/lib/private-api-gateway";
import { checkoutEnabled } from "./config";

type Context = { params: Promise<{ path?: string[] }> };

/** Forwards only the listed paths, and nothing while checkout is off. */
export function orderGateway(
  prefix: "" | "admin/",
  allowed: Record<string, RegExp>,
) {
  return async (req: NextRequest, { params }: Context) => {
    const path = (await params).path?.join("/") ?? "";
    if (!checkoutEnabled() || !allowed[req.method]?.test(path))
      return Response.json(
        {
          error: { code: "NOT_FOUND", message: "Not found" },
          meta: { requestId: crypto.randomUUID() },
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    return forwardPrivateJson(req, `${prefix}${path}`);
  };
}
