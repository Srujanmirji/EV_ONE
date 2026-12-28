"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest } from "@/components/leads/request";
import { AuditWorkspace, type AuditRequestFn } from "./workspace";

const request: AuditRequestFn = (query) =>
  privateRequest(`/admin/audit/api${query}`);

export function AuditSession() {
  return (
    <LocalWorkspaceSession destination="/admin/audit">
      <AuditWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
