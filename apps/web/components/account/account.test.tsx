// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { accountEnabled } from "@/lib/account/config";
import { AccountSettings } from "./account";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("is off unless switched on in development", () => {
  const env = {
    ACCOUNT_ENABLED: "true",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    NODE_ENV: "development",
  };
  expect(accountEnabled(env)).toBe(true);
  expect(accountEnabled({ ...env, ACCOUNT_ENABLED: undefined })).toBe(false);
  expect(accountEnabled({ ...env, NODE_ENV: "production" })).toBe(false);
});

it("asks twice before requesting deletion", async () => {
  const calls: string[] = [];
  let pending: object | null = null;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}`);
    if (init.method === "POST")
      pending = {
        id: "7f088e6e-32fd-4086-af08-0aef72dabef2",
        status: "PENDING",
        requestedAt: "2026-12-23T10:00:00.000Z",
        resolvedAt: null,
      };
    const data = url.endsWith("consents") ? [] : pending;
    return Promise.resolve(
      Response.json({
        data,
        meta: { requestId: "7f088e6e-32fd-4086-af08-0aef72dabef2" },
      }),
    );
  });
  render(<AccountSettings links={[]} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Request account deletion" }),
  );
  expect(calls).not.toContain("POST /account/api/delete-request");
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(await screen.findByText(/nothing has been deleted/)).toBeTruthy();
  expect(calls).toContain("POST /account/api/delete-request");
});
