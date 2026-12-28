import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as staff from "@/app/admin/listing-reports/api/[[...path]]/route";
import * as reporting from "@/app/listing-reports/api/[[...path]]/route";

const request = (method: string) =>
  ({
    method,
    url: "http://localhost/",
    headers: new Headers(),
  }) as unknown as NextRequest;
const at = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const id = "00000000-0000-4000-8000-000000000001";
const report = at("listings", id, "reports");

const on = () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
  vi.stubEnv("LISTING_REVIEW_ENABLED", "true");
};
afterEach(() => vi.unstubAllEnvs());

describe("listing report gateways", () => {
  it("answers 404 while listing review is off", async () => {
    on();
    vi.stubEnv("LISTING_REVIEW_ENABLED", "false");
    expect((await reporting.POST(request("POST"), report)).status).toBe(404);
    expect((await staff.GET(request("GET"), at())).status).toBe(404);
    expect((await staff.POST(request("POST"), at(id, "status"))).status).toBe(
      404,
    );
  });

  it("forwards only the paths it names", async () => {
    on();
    for (const path of [
      at("listings"),
      at("listings", id),
      at("listings", "..", "reports"),
    ])
      expect((await reporting.POST(request("POST"), path)).status).toBe(404);
    expect((await staff.GET(request("GET"), at("..", "users"))).status).toBe(
      404,
    );
    expect((await staff.POST(request("POST"), at())).status).toBe(404);
  });
});
