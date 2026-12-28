import { afterEach, expect, it, vi } from "vitest";
import { logError } from "./log";

afterEach(() => vi.restoreAllMocks());

it("writes one JSON line, leaving out a request ID it does not have", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  logError("web.api_request_failed", "used-evs");
  expect(spy).toHaveBeenCalledTimes(1);
  const line = String(spy.mock.calls[0]![0]);
  expect(line).not.toContain("\n");
  expect(JSON.parse(line)).toEqual({
    timestamp: expect.any(String),
    level: "error",
    event: "web.api_request_failed",
    route: "used-evs",
  });
});
