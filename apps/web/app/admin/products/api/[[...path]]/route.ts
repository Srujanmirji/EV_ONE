import type { NextRequest } from "next/server";
import { productAdminEnabled } from "@/lib/product-admin/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";

export const dynamic = "force-dynamic";

const uuid = "[a-fA-F0-9-]{36}";
const allowed = {
  GET: new RegExp(`^(?:products(?:/${uuid})?|product-variants)$`),
  POST: new RegExp(
    `^(?:products(?:/${uuid})?|product-categories|media/(?:presign|${uuid}/complete))$`,
  ),
};

async function gateway(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/") ?? "";
  const rule = allowed[req.method as keyof typeof allowed];
  if (!productAdminEnabled() || !rule?.test(path))
    return Response.json(
      {
        error: { code: "NOT_FOUND", message: "Not found" },
        meta: { requestId: crypto.randomUUID() },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return forwardPrivateJson(
    req,
    path.startsWith("media/") ? path : `admin/${path}`,
  );
}

export { gateway as GET, gateway as POST };
