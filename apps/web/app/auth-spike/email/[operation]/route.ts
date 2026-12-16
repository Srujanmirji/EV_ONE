import {
  LOCAL_EMAIL_API_PATH,
  LOCAL_EMAIL_OPERATIONS,
  LOCAL_EMAIL_ORIGIN,
  type LocalEmailOperation,
} from "@evone/contracts";
import {
  localEmailApiOrigin,
  localEmailEnabled,
} from "@/lib/auth-spike/local-email";

type Context = { params: Promise<{ operation: string }> };
const noStore = { "Cache-Control": "no-store" };

async function relay(request: Request, { params }: Context) {
  const { operation } = await params;
  if (
    !localEmailEnabled() ||
    request.headers.get("host") !== new URL(LOCAL_EMAIL_ORIGIN).host ||
    !Object.hasOwn(LOCAL_EMAIL_OPERATIONS, operation)
  ) {
    return new Response(null, { status: 404, headers: noStore });
  }
  if (
    request.method !== LOCAL_EMAIL_OPERATIONS[operation as LocalEmailOperation]
  )
    return new Response(null, { status: 405, headers: noStore });
  const isPost = request.method === "POST";
  if (isPost && request.headers.get("origin") !== LOCAL_EMAIL_ORIGIN)
    return new Response(null, { status: 403, headers: noStore });
  const origin = localEmailApiOrigin();
  if (!origin) return new Response(null, { status: 503, headers: noStore });
  try {
    const upstream = await fetch(
      `${origin}${LOCAL_EMAIL_API_PATH}/${operation}`,
      {
        method: request.method,
        headers: {
          "content-type": "application/json",
          cookie: request.headers.get("cookie") ?? "",
          ...(isPost ? { origin: LOCAL_EMAIL_ORIGIN } : {}),
        },
        body: isPost ? await request.text() : undefined,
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
      (status.delivery === "capture" || status.delivery === "smtp")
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
