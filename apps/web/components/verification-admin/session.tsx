"use client";

import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { privateRequest } from "@/components/leads/request";
import { VerificationWorkspace, type VerificationRequest } from "./workspace";

const request: VerificationRequest = (path, body) =>
  privateRequest(
    `/admin/verifications/api/${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function VerificationAdminSession() {
  return (
    <LocalWorkspaceSession destination="/admin/verifications">
      <VerificationWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
