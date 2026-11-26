import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

function failure(status: number, message: string, authenticate = true) {
  return Response.json(
    {
      error: {
        code:
          status === 401
            ? "UNAUTHENTICATED"
            : status === 403
              ? "FORBIDDEN"
              : status === 404
                ? "NOT_FOUND"
                : status === 503
                  ? "SERVICE_UNAVAILABLE"
                  : "BAD_REQUEST",
        message,
      },
      meta: { requestId: randomUUID() },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(status === 401 && authenticate
          ? { "WWW-Authenticate": "Bearer" }
          : {}),
      },
    },
  );
}
export async function forwardPrivateJson(
  req: NextRequest,
  path: string,
  webOrigin: string,
  mode: "bearer" | "evone" = "bearer",
) {
  const requestOrigin = req.headers.get("origin");
  const sessionMode = mode === "evone";
  if (
    (requestOrigin || (sessionMode && req.method !== "GET")) &&
    requestOrigin !== webOrigin
  )
    return failure(403, "Origin not allowed");
  if (sessionMode && req.headers.get("host") !== new URL(webOrigin).host)
    return failure(404, "Not found");

  const authorization = req.headers.get("authorization") ?? "";
  const cookie = req.cookies.get(
    "__Secure-evone-email-spike.session_token",
  )?.value;
  if (
    sessionMode
      ? !cookie || cookie.length > 8192
      : !/^Bearer [A-Za-z0-9_.-]+$/.test(authorization) ||
        authorization.length > 8200
  )
    return failure(401, "Sign in before continuing", !sessionMode);
  try {
    const origin = new URL(process.env.API_BASE_URL ?? "");
    if (
      origin.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
      origin.username ||
      origin.password ||
      origin.search ||
      origin.hash ||
      origin.pathname !== "/"
    )
      return failure(503, "Local API is not configured");
    let body: string | undefined;
    if (req.method !== "GET") {
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        return failure(400, "JSON body required");
      const reader = req.body?.getReader();
      if (!reader) return failure(400, "JSON body required");
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > 131072) {
            await reader.cancel();
            return failure(413, "Request is too large");
          }
          chunks.push(chunk.value);
        }
      } finally {
        reader.releaseLock();
      }
      body = Buffer.concat(chunks).toString("utf8");
    }
    const upstream = await fetch(
      `${origin.origin}/api/v1/${path}${new URL(req.url).search}`,
      {
        method: req.method,
        headers: {
          ...(sessionMode
            ? {
                Cookie: `__Secure-evone-email-spike.session_token=${encodeURIComponent(cookie!)}`,
                ...(requestOrigin ? { Origin: requestOrigin } : {}),
              }
            : { Authorization: authorization }),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...(upstream.status === 401 && !sessionMode
          ? { "WWW-Authenticate": "Bearer" }
          : {}),
      },
    });
  } catch {
    return failure(503, "Private API is unavailable. Retry shortly.");
  }
}
