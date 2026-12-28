import { randomUUID } from "node:crypto";
import { AdminRefundHeaders, EVONE_SESSION_COOKIE } from "@evone/contracts";
import { authApiOrigin, authOrigin } from "./auth/local-email";
import { logError } from "./log";
import type { NextRequest } from "next/server";

function failure(requestId: string, status: number, message: string) {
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
      meta: { requestId },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
/** The body as text, or null once it passes `max` bytes. */
export async function readLimited(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > max) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function forwardPrivateJson(req: NextRequest, path: string) {
  // One ID per request: the error body, this log and the API log all carry it.
  const requestId = randomUUID();
  // The first segment only: later ones can hold record IDs.
  const route = path.replace(/\/.*/, "");
  const webOrigin = authOrigin();
  if (!webOrigin || req.headers.get("host") !== new URL(webOrigin).host)
    return failure(requestId, 404, "Not found");
  const requestOrigin = req.headers.get("origin");
  if ((requestOrigin || req.method !== "GET") && requestOrigin !== webOrigin)
    return failure(requestId, 403, "Origin not allowed");

  const cookie = req.cookies.get(EVONE_SESSION_COOKIE)?.value;
  if (!cookie || cookie.length > 8192)
    return failure(requestId, 401, "Sign in before continuing");

  const origin = authApiOrigin();
  if (!origin) {
    logError("web.api_not_configured", route, requestId);
    return failure(requestId, 503, "Private API is not configured");
  }
  try {
    let body: string | undefined;
    if (req.method !== "GET") {
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        return failure(requestId, 400, "JSON body required");
      if (!req.body) return failure(requestId, 400, "JSON body required");
      const text = await readLimited(req, 131072);
      if (text === null) return failure(requestId, 413, "Request is too large");
      body = text;
    }
    // The API counts write limits per address; it believes this only when
    // API_TRUSTED_PROXY_HOPS says so.
    const forwardedFor = req.headers.get("x-forwarded-for");
    const idempotencyKey = AdminRefundHeaders.shape[
      "Idempotency-Key"
    ].safeParse(req.headers.get("idempotency-key")).data;
    const upstream = await fetch(
      `${origin}/api/v1/${path}${new URL(req.url).search}`,
      {
        method: req.method,
        headers: {
          Cookie: `${EVONE_SESSION_COOKIE}=${encodeURIComponent(cookie)}`,
          "X-Request-ID": requestId,
          ...(requestOrigin ? { Origin: requestOrigin } : {}),
          ...(forwardedFor ? { "X-Forwarded-For": forwardedFor } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        ...(body === undefined ? {} : { body }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (upstream.status >= 500)
      logError("web.api_error_response", route, requestId);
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
    logError("web.api_request_failed", route, requestId);
    return failure(
      requestId,
      503,
      "Private API is unavailable. Retry shortly.",
    );
  }
}
