export function localEmailEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.NODE_ENV === "development" && env.LOCAL_EMAIL_AUTH_ENABLED === "true"
  );
}

export function localEmailApiOrigin() {
  const origin = URL.parse(process.env.API_BASE_URL ?? "");
  return origin?.protocol === "http:" &&
    origin.hostname === "127.0.0.1" &&
    origin.href === `${origin.origin}/`
    ? origin.origin
    : null;
}
