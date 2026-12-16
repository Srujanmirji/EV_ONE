import type { NextRequest } from "next/server";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!enquiriesEnabled() || !/^[a-fA-F0-9-]{36}$/.test(id))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `listings/${id}/enquiries`);
}
