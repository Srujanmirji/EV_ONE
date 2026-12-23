import type { NextRequest } from "next/server";
import { forwardPrivateJson } from "../private-api-gateway";
import { dealersEnabled } from "./config";

/** Forwards only the listed method and path shapes, and only while enabled. */
export function dealerGateway(
  base: "dealer" | "admin/dealers",
  allowed: Record<string, RegExp>,
) {
  return async (
    req: NextRequest,
    { params }: { params: Promise<{ path?: string[] }> },
  ) => {
    const path = (await params).path?.join("/") ?? "";
    if (!dealersEnabled() || !allowed[req.method]?.test(path))
      return Response.json(
        {
          error: { code: "NOT_FOUND", message: "Not found" },
          meta: { requestId: crypto.randomUUID() },
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    return forwardPrivateJson(req, `${base}${path ? `/${path}` : ""}`);
  };
}
