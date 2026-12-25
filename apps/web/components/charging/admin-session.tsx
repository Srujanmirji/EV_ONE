"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest } from "@/components/leads/request";
import {
  type ChargerAdminRequestFn,
  ChargerReportWorkspace,
} from "./admin-workspace";

const request: ChargerAdminRequestFn = (path, body) =>
  privateRequest(
    `/admin/charger-reports/api${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function ChargerReportSession() {
  return (
    <LocalWorkspaceSession destination="/admin/charger-reports">
      <ChargerReportWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
