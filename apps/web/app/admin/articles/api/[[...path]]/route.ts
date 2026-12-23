import type { NextRequest } from "next/server";
import { articleEditorEnabled } from "@/lib/article-editor/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (
    !articleEditorEnabled() ||
    !/^(?:[a-fA-F0-9-]{36}(?:\/(?:submit|review|unpublish|discard-correction))?)?$/.test(
      path,
    )
  )
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `admin/articles${path ? `/${path}` : ""}`);
}
export { gateway as GET, gateway as POST, gateway as PATCH };
