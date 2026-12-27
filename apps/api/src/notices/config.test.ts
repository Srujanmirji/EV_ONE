import { expect, it } from "vitest";
import { loadNoticeConfig } from "./config.js";

const env: NodeJS.ProcessEnv = {
  EMAIL_NOTICES_ENABLED: "true",
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:5432/synthetic",
  NOTICE_EMAIL_TRANSPORT: "resend",
  NOTICE_RESEND_API_KEY: "re_synthetic",
  NOTICE_RESEND_FROM: "notices@example.com",
};

it("selects Resend for notices", () => {
  expect(loadNoticeConfig(env)).toMatchObject({
    NOTICE_EMAIL_TRANSPORT: "resend",
  });
});

it.each([
  ["NOTICE_EMAIL_TRANSPORT", "sendgrid"],
  ["NOTICE_RESEND_API_KEY", undefined],
  ["NOTICE_RESEND_API_KEY", "re_synthetic secret"],
  ["NOTICE_RESEND_FROM", undefined],
  ["DATABASE_URL", undefined],
])("refuses a bad %s without quoting values", (name, value) => {
  expect(() => loadNoticeConfig({ ...env, [name]: value })).toThrow(
    new RegExp(`^Invalid email notice configuration: ${name}$`),
  );
});

it("lists the bad names for the startup log", () => {
  let caught: unknown;
  try {
    loadNoticeConfig({ ...env, NOTICE_RESEND_FROM: "private-value" });
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ invalidKeys: ["NOTICE_RESEND_FROM"] });
});

it("keeps SMTP as the default", () => {
  expect(() =>
    loadNoticeConfig({ ...env, NOTICE_EMAIL_TRANSPORT: undefined }),
  ).toThrow(/NOTICE_SMTP_HOST/);
});
