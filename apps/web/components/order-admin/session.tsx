"use client";

import { ErrorEnvelope } from "@evone/contracts";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest, RequestError } from "@/components/leads/request";
import { OrderWorkspace, type OrderAdminRequestFn } from "./workspace";

const request: OrderAdminRequestFn = async (path, body, idempotencyKey) => {
  const url = `/admin/orders/api/${path}`;
  if (!idempotencyKey)
    return privateRequest(url, body === undefined ? "GET" : "POST", body);
  // privateRequest cannot send another header.
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(body),
  });
  const data: unknown = await response.json();
  if (response.ok) return data;
  const error = ErrorEnvelope.safeParse(data);
  throw new RequestError(
    response.status,
    error.success ? error.data.error.message : "Something went wrong. Retry.",
  );
};

export function OrderAdminSession() {
  return (
    <LocalWorkspaceSession destination="/admin/orders">
      <OrderWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
