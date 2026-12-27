import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/admin/audit/api/[[...path]]/route";
import { forwardPrivateJson } from "@/lib/private-api-gateway";
import { auditAdminEnabled } from "./config";

vi.mock("@/lib/private-api-gateway", () => ({
  forwardPrivateJson: vi.fn(() => Promise.resolve(new Response("{}"))),
}));

const request = { method: "GET" } as unknown as NextRequest;
const at = (...path: string[]) => ({ params: Promise.resolve({ path }) });

const on = () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
  vi.stubEnv("AUDIT_ADMIN_ENABLED", "true");
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("audit log gateway", () => {
  it.each([undefined, "", "false", "TRUE"])(
    "is off when the flag is %s, in every environment",
    async (value) => {
      on();
      expect(auditAdminEnabled({ ...process.env })).toBe(true);
      vi.stubEnv("AUDIT_ADMIN_ENABLED", value);
      expect(auditAdminEnabled()).toBe(false);
      expect((await GET(request, at())).status).toBe(404);
      expect(forwardPrivateJson).not.toHaveBeenCalled();
    },
  );

  it("needs sign-in to be switched on as well", () => {
    expect(auditAdminEnabled({ AUDIT_ADMIN_ENABLED: "true" })).toBe(false);
  });

  it("forwards the list and no path below it", async () => {
    on();
    expect((await GET(request, at("..", "users"))).status).toBe(404);
    expect(forwardPrivateJson).not.toHaveBeenCalled();
    await GET(request, at());
    expect(forwardPrivateJson).toHaveBeenCalledWith(
      request,
      "admin/audit-events",
    );
  });
});
