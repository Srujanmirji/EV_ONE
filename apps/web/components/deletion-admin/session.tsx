"use client";

import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { privateRequest } from "@/components/leads/request";
import { DeletionWorkspace, type DeletionAdminRequestFn } from "./workspace";

const request: DeletionAdminRequestFn = (path, body) =>
  privateRequest(
    `/admin/deletion-requests/api${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function DeletionAdminSession() {
  return (
    <LocalWorkspaceSession destination="/admin/deletion-requests">
      <DeletionWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
