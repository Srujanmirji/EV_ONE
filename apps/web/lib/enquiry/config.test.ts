import { expect, it } from "vitest";
import { enquiriesEnabled } from "./config";

it("requires development, local auth and its own flag", () => {
  const enabled = {
    NODE_ENV: "development",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    ENQUIRIES_ENABLED: "true",
  };
  expect(enquiriesEnabled(enabled)).toBe(true);
  for (const override of [
    { NODE_ENV: "production" },
    { LOCAL_EMAIL_AUTH_ENABLED: "false" },
    { ENQUIRIES_ENABLED: undefined },
  ])
    expect(enquiriesEnabled({ ...enabled, ...override })).toBe(false);
});
