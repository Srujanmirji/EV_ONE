import type { NextRequest } from "next/server";
import { auditAdminEnabled } from "@/lib/audit-admin/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

/** One read, no paths below it and no writes. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  if (!auditAdminEnabled() || (await params).path?.length)
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, "admin/audit-events");
}
