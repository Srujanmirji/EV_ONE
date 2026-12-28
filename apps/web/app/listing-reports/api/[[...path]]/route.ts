import type { NextRequest } from "next/server";
import { listingReviewEnabled } from "@/lib/listing-review/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (
    !listingReviewEnabled() ||
    !/^listings\/[a-fA-F0-9-]{36}\/reports$/.test(path)
  )
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, path);
}
