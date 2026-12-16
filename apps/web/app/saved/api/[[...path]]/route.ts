import type { NextRequest } from "next/server";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const allowed: Record<string, RegExp> = {
  GET: /^$/,
  POST: /^$/,
  DELETE: /^[a-fA-F0-9-]{36}$/,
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
  return forwardPrivateJson(req, `me/favourites${path ? `/${path}` : ""}`);
}

export { gateway as GET, gateway as POST, gateway as DELETE };
