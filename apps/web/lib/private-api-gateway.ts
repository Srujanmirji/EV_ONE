import { randomUUID } from "node:crypto";
import { EVONE_SESSION_COOKIE, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { localEmailApiOrigin } from "./auth-spike/local-email";
import type { NextRequest } from "next/server";

const webHost = new URL(LOCAL_EMAIL_ORIGIN).host;

function failure(status: number, message: string) {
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
      },
    },
  );
}
export async function forwardPrivateJson(req: NextRequest, path: string) {
  if (req.headers.get("host") !== webHost) return failure(404, "Not found");
  const requestOrigin = req.headers.get("origin");
  if (
    (requestOrigin || req.method !== "GET") &&
    requestOrigin !== LOCAL_EMAIL_ORIGIN
  )
    return failure(403, "Origin not allowed");

  const cookie = req.cookies.get(EVONE_SESSION_COOKIE)?.value;
  if (!cookie || cookie.length > 8192)
    return failure(401, "Sign in before continuing");

  const origin = localEmailApiOrigin();
  if (!origin) return failure(503, "Local API is not configured");
  try {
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
    // The API counts write limits per address; it believes this only when
    // API_TRUSTED_PROXY_HOPS says so.
    const forwardedFor = req.headers.get("x-forwarded-for");
    const upstream = await fetch(
      `${origin}/api/v1/${path}${new URL(req.url).search}`,
      {
        method: req.method,
        headers: {
          Cookie: `${EVONE_SESSION_COOKIE}=${encodeURIComponent(cookie)}`,
          ...(requestOrigin ? { Origin: requestOrigin } : {}),
          ...(forwardedFor ? { "X-Forwarded-For": forwardedFor } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    const retryAfter = upstream.headers.get("retry-after");
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...(retryAfter ? { "Retry-After": retryAfter } : {}),
      },
    });
  } catch {
    return failure(503, "Private API is unavailable. Retry shortly.");
  }
}
