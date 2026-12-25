"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest } from "@/components/leads/request";
import { OrderWorkspace, type OrderAdminRequestFn } from "./workspace";

const request: OrderAdminRequestFn = (path, body) =>
  privateRequest(
    `/admin/orders/api/${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function OrderAdminSession() {
  return (
    <LocalWorkspaceSession destination="/admin/orders">
      <OrderWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
