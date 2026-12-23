/**
 * Response headers for every web page, applied by next.config.ts. Next reads
 * them at BUILD time, so MEDIA_ORIGIN and PUBLIC_WEB_URL must be set for the
 * build, not only at runtime.
 *
 * ponytail: script-src keeps 'unsafe-inline' for Next's inline bootstrap.
 * Nonces (proxy.ts) would force every page to render per request; add them
 * when user-authored HTML or third-party scripts appear.
 */
export function securityHeaders(
  env: Record<string, string | undefined> = process.env,
) {
  const dev = env.NODE_ENV === "development";
  const hosted =
    env.VERCEL === "1" || Boolean(env.PUBLIC_WEB_URL?.startsWith("https://"));

  // Browser-side storage traffic: photo upload PUTs and signed preview URLs.
  const media: string[] = [];
  if (env.MEDIA_ORIGIN) {
    const url = URL.parse(env.MEDIA_ORIGIN);
    if (url?.protocol !== "https:" || url.origin !== env.MEDIA_ORIGIN)
      throw new Error("MEDIA_ORIGIN must be a bare https:// origin");
    media.push(url.origin);
  }
  // Local and CI builds talk to loopback fixtures and the API's preview images.
  if (!hosted) media.push("http://127.0.0.1:*", "http://localhost:*");

  const policy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...media].join(" "),
    "font-src 'self'",
    ["connect-src 'self'", ...media, ...(dev ? ["ws:"] : [])].join(" "),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(hosted ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: policy },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // Browsers ignore this over plain HTTP, so local runs are unaffected.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
  ];
}
