import { describe, expect, it } from "vitest";
import { securityHeaders } from "./security-headers";

const csp = (env: Record<string, string>) =>
  securityHeaders(env).find((h) => h.key === "Content-Security-Policy")!.value;

describe("securityHeaders", () => {
  const hosted = {
    NODE_ENV: "production",
    PUBLIC_WEB_URL: "https://web.example.test",
  };

  it("is strict on a hosted build without storage configured", () => {
    const policy = csp(hosted);
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toContain("127.0.0.1");
  });

  it("allows only the configured storage origin for images and uploads", () => {
    const origin = "https://media.example.test";
    const policy = csp({ ...hosted, MEDIA_ORIGIN: origin });
    expect(policy).toContain(`img-src 'self' data: blob: ${origin};`);
    expect(policy).toContain(`connect-src 'self' ${origin};`);
  });

  it.each([
    "http://media.example.test",
    "https://media.example.test/bucket",
    "https://media.example.test; script-src *",
  ])("rejects the storage origin %s", (MEDIA_ORIGIN) => {
    expect(() => csp({ ...hosted, MEDIA_ORIGIN })).toThrow("MEDIA_ORIGIN");
  });

  it("keeps local builds working over plain loopback HTTP", () => {
    const policy = csp({ NODE_ENV: "production" });
    expect(policy).toContain("http://127.0.0.1:*");
    expect(policy).not.toContain("upgrade-insecure-requests");
    expect(csp({ NODE_ENV: "development" })).toContain("'unsafe-eval'");
  });
});
