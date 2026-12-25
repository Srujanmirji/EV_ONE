import type { NextRequest } from "next/server";
import { financeLeadsEnabled } from "@/lib/finance/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const allowed: Record<string, RegExp> = {
  GET: /^$/,
  POST: /^[a-fA-F0-9-]{36}\/assign$/,
};

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (!financeLeadsEnabled() || !allowed[req.method]?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(
    req,
    `admin/finance-leads${path ? `/${path}` : ""}`,
  );
}

export { gateway as GET, gateway as POST };
