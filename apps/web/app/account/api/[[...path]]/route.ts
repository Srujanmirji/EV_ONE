import type { NextRequest } from "next/server";
import { accountEnabled } from "@/lib/account/config";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const allowed: Record<string, RegExp> = {
  GET: /^(consents|enquiries|export|delete-request|finance-leads|profile)$/,
  POST: /^(delete-request|(finance-leads\/)?consents\/[a-fA-F0-9-]{36}\/withdraw)$/,
  PATCH: /^profile$/,
  DELETE: /^delete-request$/,
};

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  if (
    !accountEnabled() ||
    !allowed[req.method]?.test(path) ||
    (path === "enquiries" && !enquiriesEnabled())
  )
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `me/${path}`);
}

export { gateway as GET, gateway as POST, gateway as PATCH, gateway as DELETE };
