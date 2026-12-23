"use client";

import { ErrorEnvelope } from "@evone/contracts";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { ArticleWorkspace, type ArticleRequest } from "./workspace";

const articleRequest: ArticleRequest = async (path, method = "GET", body) => {
  const response = await fetch(`/admin/articles/api${path}`, {
    method,
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    signal: AbortSignal.timeout(10000),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const error = ErrorEnvelope.safeParse(data);
    throw new Error(
      error.success
        ? error.data.error.message
        : "The editorial API is unavailable. Retry shortly.",
    );
  }
  return data;
};

export function ArticleEditorSession() {
  return (
    <LocalWorkspaceSession destination="/admin/articles">
      <ArticleWorkspace request={articleRequest} />
    </LocalWorkspaceSession>
  );
}
