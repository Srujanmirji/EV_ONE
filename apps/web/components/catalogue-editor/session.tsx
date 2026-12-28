"use client";

import { ErrorEnvelope } from "@evone/contracts";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { RequestError } from "@/components/leads/request";
import { CatalogueWorkspace, type EditorRequest } from "./workspace";

const editorRequest: EditorRequest = async (path, method = "GET", body) => {
  const response = await fetch(`/admin/catalogue/api${path}`, {
    method,
    cache: "no-store",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10000),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const error = ErrorEnvelope.safeParse(data);
    throw new RequestError(
      response.status,
      error.success
        ? error.data.error.message
        : "The catalogue API is unavailable. Retry shortly.",
    );
  }
  return data;
};

export function CatalogueEditorSession() {
  return (
    <LocalWorkspaceSession destination="/admin/catalogue">
      <CatalogueWorkspace request={editorRequest} />
    </LocalWorkspaceSession>
  );
}
