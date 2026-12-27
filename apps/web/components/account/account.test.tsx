// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/account/page";
import { accountEnabled } from "@/lib/account/config";
import { AccountSettings } from "./account";

const ID = "7f088e6e-32fd-4086-af08-0aef72dabef2";
const OTHER_ID = "7f088e6e-32fd-4086-af08-0aef72dabef3";
const meta = { requestId: ID };
const LIMIT = "Too many requests. Wait a little and try again.";

const ok = (data: unknown) => () => Response.json({ data, meta });
const fail = (status: number, code: string, message: string) => () =>
  Response.json({ error: { code, message }, meta }, { status });
const limited = fail(429, "RATE_LIMITED", LIMIT);
const broken = fail(500, "INTERNAL_ERROR", "Internal error");

const consent = (id: string, vehicle: string, withdrawnAt?: string) => ({
  id,
  vehicle,
  consentVersion: "demo-1",
  consentedAt: "2026-12-20T10:00:00.000Z",
  withdrawnAt: withdrawnAt ?? null,
  status: withdrawnAt ? "CLOSED" : "NEW",
});

const deletion = (status: "PENDING" | "CANCELLED") => ({
  id: ID,
  status,
  requestedAt: "2026-12-23T10:00:00.000Z",
  resolvedAt: null,
});

/** Stubs the account gateway; keys are "METHOD path" under /account/api/. */
function api(routes: Record<string, () => Response | Promise<Response>> = {}) {
  const all: Record<string, () => Response | Promise<Response>> = {
    "GET consents": ok([]),
    "GET finance-leads": ok([]),
    "GET delete-request": ok(null),
    ...routes,
  };
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = `${init.method} ${url.replace("/account/api/", "")}`;
    calls.push(call);
    const route = all[call];
    if (!route) throw new Error(`Unexpected ${call}`);
    return route();
  });
  return calls;
}

/** A keyboard press: the button has focus when it is activated. */
function press(name: string | RegExp, scope: HTMLElement = document.body) {
  const button = within(scope).getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
}

function expectFocusIn(heading: string) {
  const section = screen
    .getByRole("heading", { name: heading })
    .closest("section")!;
  expect(section.contains(document.activeElement)).toBe(true);
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:demo");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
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

it.each([
  ["true", "true", "/orders", "/dealer"],
  ["false", "false", null, null],
  ["true", "false", "/orders", null],
  ["false", "true", null, "/dealer"],
])(
  "links orders (%s) and the dealer console (%s) only when switched on",
  async (checkout, dealers, orders, dealer) => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
    vi.stubEnv("ACCOUNT_ENABLED", "true");
    vi.stubEnv("CHECKOUT_ENABLED", checkout);
    vi.stubEnv("DEALERS_ENABLED", dealers);
    api();
    const gateway = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
      url === "/auth/email/session"
        ? Response.json({ authenticated: true })
        : gateway(url, init),
    );
    render(<Page />);
    await screen.findByText("No enquiries sent");
    const href = (name: string) =>
      screen.queryByRole("link", { name })?.getAttribute("href") ?? null;
    expect(href("Your orders")).toBe(orders);
    expect(href("Dealer console")).toBe(dealer);
  },
);

it("keeps both withdrawals when they are made one after the other", async () => {
  const at = "2026-12-24T10:00:00.000Z";
  let answer: (response: Response) => void = () => {};
  const calls = api({
    "GET consents": ok([consent(ID, "Demo A"), consent(OTHER_ID, "Demo B")]),
    [`POST consents/${ID}/withdraw`]: () =>
      new Promise<Response>((resolve) => (answer = resolve)),
    [`POST consents/${OTHER_ID}/withdraw`]: ok(consent(OTHER_ID, "Demo B", at)),
  });
  render(<AccountSettings links={[]} />);
  await screen.findByText("Demo A");
  const card = (name: string) => screen.getByText(name).closest("li")!;
  press("Withdraw consent", card("Demo A"));
  press("Withdraw consent", card("Demo B"));
  press("Withdraw", card("Demo A"));
  // B waits: its answer would otherwise be merged into a list without A's.
  press("Withdraw", card("Demo B"));
  expect(calls).not.toContain(`POST consents/${OTHER_ID}/withdraw`);
  answer(ok(consent(ID, "Demo A", at))());
  await screen.findByText(/enquiry was withdrawn/);
  press("Withdraw", card("Demo B"));
  await screen.findByText("Consent for your Demo B enquiry was withdrawn.");
  expect(screen.queryByText("Enquiry open")).toBeNull();
});

it("leads from no enquiries to the used EV listings", async () => {
  api();
  render(<AccountSettings links={[]} />);
  const link = await screen.findByRole("link", { name: "Browse used EVs" });
  expect(link.getAttribute("href")).toBe("/used-evs");
});

it("returns focus to the button after 'Keep as it is'", async () => {
  api();
  render(<AccountSettings links={[]} />);
  await screen.findByRole("button", { name: "Request account deletion" });
  expect(document.activeElement).toBe(document.body);
  press("Request account deletion");
  expect(document.activeElement).toBe(screen.getByRole("group"));
  press("Keep as it is");
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Request account deletion" }),
  );
});

it("withdraws one consent, says so and keeps focus in the section", async () => {
  const calls = api({
    "GET consents": ok([
      consent(ID, "Demo scooter"),
      consent(OTHER_ID, "Demo car"),
    ]),
    [`POST consents/${OTHER_ID}/withdraw`]: ok(
      consent(OTHER_ID, "Demo car", "2026-12-27T10:00:00.000Z"),
    ),
  });
  render(<AccountSettings links={[]} />);
  await screen.findByText("Demo car");
  const [first, second] = screen.getAllByRole("listitem") as [
    HTMLElement,
    HTMLElement,
  ];
  // A second open question must not steal focus when the list changes.
  press("Withdraw consent", first);
  press("Withdraw consent", second);
  press("Withdraw", second);
  expect(
    await screen.findByText("Consent for your Demo car enquiry was withdrawn."),
  ).toBeTruthy();
  expect(calls).toContain(`POST consents/${OTHER_ID}/withdraw`);
  expect(within(second).getByText(/^Withdrawn /)).toBeTruthy();
  expect(first.contains(document.activeElement)).toBe(false);
  // Focus moves in an effect, which can run after the message is on screen.
  await waitFor(() => expectFocusIn("Enquiries and consent"));
});

it.each([
  [broken, "Your consent was not withdrawn. Try again."],
  [limited, LIMIT],
])("explains a failed withdrawal", async (response, message) => {
  api({
    "GET consents": ok([consent(ID, "Demo car")]),
    [`POST consents/${ID}/withdraw`]: response,
  });
  render(<AccountSettings links={[]} />);
  await screen.findByText("Demo car");
  press("Withdraw consent");
  press("Withdraw");
  expect((await screen.findByRole("alert")).textContent).toBe(message);
  expect(screen.getByText("Enquiry open")).toBeTruthy();
});

it("asks twice before requesting deletion, then can cancel it", async () => {
  const calls = api({
    "POST delete-request": ok(deletion("PENDING")),
    "DELETE delete-request": ok(deletion("CANCELLED")),
  });
  render(<AccountSettings links={[]} />);
  await screen.findByRole("button", { name: "Request account deletion" });
  press("Request account deletion");
  expect(calls).not.toContain("POST delete-request");

  press("Send request");
  expect(
    await screen.findByText("Your deletion request was sent."),
  ).toBeTruthy();
  expect(screen.getByText(/nothing has been deleted/)).toBeTruthy();
  expect(calls).toContain("POST delete-request");
  expectFocusIn("Delete your account");

  press("Cancel request");
  expect(
    await screen.findByText("Your deletion request was cancelled."),
  ).toBeTruthy();
  expect(calls).toContain("DELETE delete-request");
  expectFocusIn("Delete your account");
});

it.each([
  [broken, "That did not work. Try again."],
  [limited, LIMIT],
])("explains a failed deletion request", async (response, message) => {
  api({ "POST delete-request": response });
  render(<AccountSettings links={[]} />);
  await screen.findByRole("button", { name: "Request account deletion" });
  press("Request account deletion");
  press("Send request");
  expect((await screen.findByRole("alert")).textContent).toBe(message);
});

it("downloads the export as a JSON file", async () => {
  const lists = Object.fromEntries(
    [
      "roles",
      "sessions",
      "dealerMemberships",
      "dealerInvites",
      "articles",
      "emailNotices",
      "listings",
      "photos",
      "savedListings",
      "enquiriesSent",
      "financeLeads",
      "cartItems",
      "orders",
      "catalogueDrafts",
      "activity",
      "deletionRequests",
      "chargerReports",
      "notIncluded",
    ].map((key) => [key, []]),
  );
  api({
    "GET export": ok({
      exportedAt: "2026-12-27T10:00:00.000Z",
      account: {},
      ...lists,
    }),
  });
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
  render(<AccountSettings links={[]} />);
  press("Download your data");
  expect(await screen.findByText(/Your file was prepared/)).toBeTruthy();
  expect(saved).toEqual(["evone-my-data.json"]);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:demo");
});

it.each([
  [broken, "The file was not prepared. Try again."],
  [limited, LIMIT],
])("explains a failed export", async (response, message) => {
  api({ "GET export": response });
  render(<AccountSettings links={[]} />);
  press("Download your data");
  expect(await screen.findByText(message)).toBeTruthy();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
