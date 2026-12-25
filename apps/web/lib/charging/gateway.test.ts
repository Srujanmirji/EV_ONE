import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/admin/charger-reports/api/[[...path]]/route";
import { POST } from "@/app/charging/api/[[...path]]/route";

const request = (method: string) => ({ method }) as unknown as NextRequest;
const at = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const report = at("stations", "demo-harbour", "reports");

const on = () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
  vi.stubEnv("CHARGING_ENABLED", "true");
};
afterEach(() => vi.unstubAllEnvs());

describe("charging gateways", () => {
  it("answers 404 while the feature is off", async () => {
    on();
    vi.stubEnv("CHARGING_ENABLED", "false");
    expect((await POST(request("POST"), report)).status).toBe(404);
    expect((await GET(request("GET"), at())).status).toBe(404);
  });

  it("forwards only the paths it names", async () => {
    on();
    expect((await POST(request("POST"), at("stations"))).status).toBe(404);
    expect((await GET(request("GET"), at("..", "users"))).status).toBe(404);
  });
});
