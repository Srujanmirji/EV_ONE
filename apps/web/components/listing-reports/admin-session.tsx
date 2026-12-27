"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest } from "@/components/leads/request";
import {
  type ListingReportRequestFn,
  ListingReportWorkspace,
} from "./admin-workspace";

const request: ListingReportRequestFn = (path, body) =>
  privateRequest(
    `/admin/listing-reports/api${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

export function ListingReportSession() {
  return (
    <LocalWorkspaceSession destination="/admin/listing-reports">
      <ListingReportWorkspace request={request} />
    </LocalWorkspaceSession>
  );
}
