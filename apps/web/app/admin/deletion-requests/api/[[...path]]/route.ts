import type { NextRequest } from "next/server";
import { deletionAdminEnabled } from "@/lib/deletion-admin/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const allowed = { GET: /^$/, POST: /^[a-fA-F0-9-]{36}\/status$/ };

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  const rule = allowed[req.method as keyof typeof allowed];
  if (!deletionAdminEnabled() || !rule?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(
    req,
    `admin/deletion-requests${path ? `/${path}` : ""}`,
  );
}

export { gateway as GET, gateway as POST };
