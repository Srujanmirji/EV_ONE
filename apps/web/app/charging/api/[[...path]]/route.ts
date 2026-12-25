import type { NextRequest } from "next/server";
import { chargingAdminEnabled } from "@/lib/charging/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  // Reports need both the feature and sign-in, the same test as the admin queue.
  if (
    !chargingAdminEnabled() ||
    !/^stations\/[a-z0-9-]{1,64}\/reports$/.test(path)
  )
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `charging/${path}`);
}
