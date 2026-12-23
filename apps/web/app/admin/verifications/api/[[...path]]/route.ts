import type { NextRequest } from "next/server";
import { forwardPrivateJson } from "@/lib/private-api-gateway";
import { verificationAdminEnabled } from "@/lib/verification-admin/config";

export const dynamic = "force-dynamic";

const uuid = "[a-fA-F0-9-]{36}";
const allowed = {
  GET: /^(?:verifications|inspection-partners|verification-listings\/[a-z0-9-]{1,160})$/,
  POST: new RegExp(
    `^(?:verifications(?:/${uuid}/(?:approve|revoke))?|inspection-partners(?:/${uuid}/status)?)$`,
  ),
};

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  const rule = allowed[req.method as keyof typeof allowed];
  if (!verificationAdminEnabled() || !rule?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(req, `admin/${path}`);
}

export { gateway as GET, gateway as POST };
