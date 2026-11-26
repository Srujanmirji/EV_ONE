"use client";
import { useCallback, useMemo } from "react";
import { SignIn, useAuth } from "@clerk/nextjs";
import { ErrorEnvelope } from "@evone/contracts";
import { Skeleton } from "@evone/ui";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { CatalogueWorkspace } from "./workspace";
import type { EditorRequest } from "./workspace";

const editorRequest =
  (readToken?: () => Promise<string | null>): EditorRequest =>
  async (path, method = "GET", body) => {
    const token = readToken ? await readToken() : null;
    if (readToken && !token)
      throw new Error("Sign in again before continuing.");
    const response = await fetch(`/admin/catalogue/api${path}`, {
      method,
      cache: "no-store",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10000),
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      const error = ErrorEnvelope.safeParse(data);
      throw new Error(
        error.success
          ? error.data.error.message
          : "The catalogue API is unavailable. Retry shortly.",
      );
    }
    return data;
  };

export function CatalogueEditorSession() {
  const { isLoaded, isSignedIn, sessionId, getToken } = useAuth();
  const readToken = useCallback(
    () => getToken({ template: "evone-api" }),
    [getToken],
  );
  const request = useMemo(() => editorRequest(readToken), [readToken]);
  if (!isLoaded) return <Skeleton label="Loading catalogue session" />;
  if (!isSignedIn)
    return <SignIn routing="hash" forceRedirectUrl="/admin/catalogue" />;
  return <CatalogueWorkspace key={sessionId} request={request} />;
}

const localEditorRequest = editorRequest();
export function LocalCatalogueEditorSession() {
  return (
    <LocalWorkspaceSession destination="/admin/catalogue">
      <CatalogueWorkspace request={localEditorRequest} />
    </LocalWorkspaceSession>
  );
}
