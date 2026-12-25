"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest } from "@/components/leads/request";
import { AdminFinanceWorkspace } from "./admin-workspace";
import type { FinanceRequestFn } from "./lead-form";

const request: FinanceRequestFn = (path, body) =>
  privateRequest(
    `/admin/finance/api${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function AdminFinanceSession() {
  return (
    <LocalWorkspaceSession destination="/admin/finance">
      <AdminFinanceWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
