import { isIP } from "node:net";
import {
  AUTH_CLIENT_IP_HEADER,
  AUTH_PROXY_SECRET_HEADER,
  LOCAL_EMAIL_API_PATH,
  LOCAL_EMAIL_OPERATIONS,
  type LocalEmailOperation,
} from "@evone/contracts";
import { authApiOrigin, authOrigin } from "@/lib/auth-spike/local-email";
import { readLimited } from "@/lib/private-api-gateway";

type Context = { params: Promise<{ operation: string }> };
const noStore = { "Cache-Control": "no-store" };

/**
 * Production only: tells the API who the client is. The header named by
 * AUTH_CLIENT_IP_HEADER must be one the hosting platform overwrites; the last
 * entry is the one the nearest proxy appended.
 */
function proxyHeaders(request: Request): Record<string, string> | null {
  if (process.env.NODE_ENV !== "production") return {};
  const { AUTH_PROXY_SECRET, AUTH_CLIENT_IP_HEADER: name } = process.env;
  const ip = name ? request.headers.get(name)?.split(",").at(-1)?.trim() : "";
  return AUTH_PROXY_SECRET && ip && isIP(ip)
    ? {
        [AUTH_PROXY_SECRET_HEADER]: AUTH_PROXY_SECRET,
        [AUTH_CLIENT_IP_HEADER]: ip,
      }
    : null;
}

async function relay(request: Request, { params }: Context) {
  const { operation } = await params;
  const webOrigin = authOrigin();
  if (
    !webOrigin ||
    request.headers.get("host") !== new URL(webOrigin).host ||
    !Object.hasOwn(LOCAL_EMAIL_OPERATIONS, operation)
  ) {
    return new Response(null, { status: 404, headers: noStore });
  }
  if (
    request.method !== LOCAL_EMAIL_OPERATIONS[operation as LocalEmailOperation]
  )
    return new Response(null, { status: 405, headers: noStore });
  const isPost = request.method === "POST";
  if (isPost && request.headers.get("origin") !== webOrigin)
    return new Response(null, { status: 403, headers: noStore });
  const origin = authApiOrigin();
  const proxy = proxyHeaders(request);
  if (!origin || !proxy)
    return new Response(null, { status: 503, headers: noStore });
  try {
    // Anyone can call this: an email and a code never need more than this.
    const body = isPost ? await readLimited(request, 4096) : undefined;
    if (body === null)
      return new Response(null, { status: 413, headers: noStore });
    const upstream = await fetch(
      `${origin}${LOCAL_EMAIL_API_PATH}/${operation}`,
      {
        method: request.method,
        headers: {
          "content-type": "application/json",
          cookie: request.headers.get("cookie") ?? "",
          ...(isPost ? { origin: webOrigin } : {}),
          ...proxy,
        },
        ...(body === undefined ? {} : { body }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(operation === "send" ? 14000 : 5000),
      },
    );
    const outgoing = new Headers(noStore);
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) outgoing.set("Retry-After", retryAfter);
    if (!upstream.ok)
      return new Response(null, { status: upstream.status, headers: outgoing });

    const status: unknown = await upstream.json();
    if (typeof status !== "object" || status === null) throw new Error();
    for (const cookie of upstream.headers.getSetCookie()) {
      if (cookie.startsWith("__Secure-evone-email-spike."))
        outgoing.append("Set-Cookie", cookie);
    }
    if (
      operation === "session" &&
      "authenticated" in status &&
      typeof status.authenticated === "boolean" &&
      "delivery" in status &&
      ["capture", "smtp", "email"].includes(status.delivery as string)
    )
      return Response.json(
        { authenticated: status.authenticated, delivery: status.delivery },
        { headers: outgoing },
      );
    if (operation !== "session" && "ok" in status && status.ok === true)
      return Response.json({ ok: true }, { headers: outgoing });
    throw new Error();
  } catch {
    return new Response(null, { status: 503, headers: noStore });
  }
}
export const GET = relay;
export const POST = relay;
