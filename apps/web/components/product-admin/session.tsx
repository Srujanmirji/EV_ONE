"use client";

import { ErrorEnvelope } from "@evone/contracts";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { ProductWorkspace, type ProductRequest } from "./workspace";

const productRequest: ProductRequest = async (path, body) => {
  let response: Response, data: unknown;
  try {
    response = await fetch(`/admin/products/api${path}`, {
      cache: "no-store",
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
      signal: AbortSignal.timeout(20000),
    });
    data = await response.json();
  } catch {
    throw new Error("The admin API is unavailable. Retry shortly.");
  }
  if (!response.ok) {
    const error = ErrorEnvelope.safeParse(data);
    throw new Error(
      error.success
        ? error.data.error.message
        : "The admin API is unavailable. Retry shortly.",
    );
  }
  return data;
};

export function ProductAdminSession() {
  return (
    <LocalWorkspaceSession destination="/admin/products">
      <ProductWorkspace request={productRequest} />
    </LocalWorkspaceSession>
  );
}
