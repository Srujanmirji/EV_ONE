import type { NextRequest } from "next/server";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const allowed: Record<string, RegExp> = {
  GET: /^$/,
  POST: /^[a-fA-F0-9-]{36}\/status$/,
};

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (!enquiriesEnabled() || !allowed[req.method]?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `seller/enquiries${path ? `/${path}` : ""}`);
}

export { gateway as GET, gateway as POST };
