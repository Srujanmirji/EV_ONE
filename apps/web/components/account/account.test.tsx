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
import * as gateways from "@/app/account/api/[[...path]]/route";
import Page from "@/app/account/page";
import { accountEnabled } from "@/lib/account/config";
import { forwardPrivateJson } from "@/lib/private-api-gateway";
import { focusWhen } from "@/lib/testing/focus-when";
import { AccountSettings } from "./account";

vi.mock("@/lib/private-api-gateway", () => ({
  forwardPrivateJson: vi.fn(async () => Response.json({})),
}));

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
    "GET profile": ok({ displayName: null }),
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

const enquiry = (
  id: string,
  status: string,
  listingSlug: string | null = "demo-scooter",
) => ({
  id,
  listingId: ID,
  status,
  createdAt: "2026-12-20T10:00:00.000Z",
  message: `DEMO question while ${status}`,
  listingSlug,
});

const sentSection = () =>
  within(
    screen
      .getByRole("heading", { name: "Enquiries you sent" })
      .closest("section")!,
  );

it("shows each sent message with its status and a link while public", async () => {
  api({
    "GET enquiries": ok([
      enquiry("7f088e6e-32fd-4086-af08-0aef72dabef4", "NEW"),
      enquiry("7f088e6e-32fd-4086-af08-0aef72dabef5", "NOTIFIED"),
      enquiry("7f088e6e-32fd-4086-af08-0aef72dabef6", "ACKNOWLEDGED"),
      enquiry("7f088e6e-32fd-4086-af08-0aef72dabef7", "CLOSED", null),
    ]),
  });
  render(<AccountSettings links={[]} showEnquiries />);
  await screen.findByText("DEMO question while NEW");
  const rows = sentSection().getAllByRole("listitem");
  expect(
    rows.map(
      (row) =>
        within(row).getByText(/^(Sent|Seller has seen it|Closed)$/).textContent,
    ),
  ).toEqual(["Sent", "Sent", "Seller has seen it", "Closed"]);
  expect(
    rows.map(
      (row) => within(row).queryByRole("link")?.getAttribute("href") ?? null,
    ),
  ).toEqual([
    "/used-evs/demo-scooter",
    "/used-evs/demo-scooter",
    "/used-evs/demo-scooter",
    null,
  ]);
  expect(
    within(rows[3]!).getByText("This listing is not public right now."),
  ).toBeTruthy();
});

it("loads the sent messages, then leads from none to the used EVs", async () => {
  let answer: (response: Response) => void = () => {};
  api({
    "GET enquiries": () =>
      new Promise<Response>((resolve) => (answer = resolve)),
  });
  render(<AccountSettings links={[]} showEnquiries />);
  expect(
    screen.getByRole("status", { name: "Loading your sent enquiries" }),
  ).toBeTruthy();
  answer(ok([])());
  await screen.findByText("No messages sent yet");
  await screen.findByText("No enquiries sent");
  // One way on, not the same button twice.
  const link = screen.getByRole("link", { name: "Browse used EVs" });
  expect(link.getAttribute("href")).toBe("/used-evs");
});

it("retries the sent messages after a failed load", async () => {
  let attempts = 0;
  api({
    "GET enquiries": () => (attempts++ ? ok([enquiry(ID, "NEW")])() : broken()),
  });
  render(<AccountSettings links={[]} showEnquiries />);
  await screen.findByText("Your sent enquiries are unavailable");
  press("Try again");
  expect(await screen.findByText("DEMO question while NEW")).toBeTruthy();
});

it("reads the statuses again after a consent is withdrawn", async () => {
  let attempts = 0;
  api({
    "GET enquiries": () => ok([enquiry(ID, attempts++ ? "CLOSED" : "NEW")])(),
    "GET consents": ok([consent(ID, "Demo car")]),
    [`POST consents/${ID}/withdraw`]: ok(
      consent(ID, "Demo car", "2026-12-27T10:00:00.000Z"),
    ),
  });
  render(<AccountSettings links={[]} showEnquiries />);
  await screen.findByText("DEMO question while NEW");
  await screen.findByText("Demo car");
  press("Withdraw consent");
  press("Withdraw");
  await screen.findByText("Consent for your Demo car enquiry was withdrawn.");
  // The old rows stay while the list is read again.
  expect(
    screen.queryByRole("status", { name: "Loading your sent enquiries" }),
  ).toBeNull();
  expect(await screen.findByText("DEMO question while CLOSED")).toBeTruthy();
  await waitFor(() => expectFocusIn("Enquiries and consent"));
});

it.each([
  ["true", true],
  ["false", false],
])(
  "shows sent enquiries on the page when enquiries are %s",
  async (flag, shown) => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
    vi.stubEnv("ACCOUNT_ENABLED", "true");
    vi.stubEnv("ENQUIRIES_ENABLED", flag);
    const calls = api({ "GET enquiries": ok([]) });
    const gateway = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
      url === "/auth/email/session"
        ? Response.json({ authenticated: true })
        : gateway(url, init),
    );
    render(<Page />);
    await screen.findByText("No enquiries sent");
    expect(
      screen.queryByRole("heading", { name: "Enquiries you sent" }) !== null,
    ).toBe(shown);
    expect(calls.includes("GET enquiries")).toBe(shown);
  },
);

it.each([
  ["GET", "true", 200],
  ["GET", "false", 404],
  ["POST", "true", 404],
] as const)(
  "forwards %s enquiries with enquiries %s as %i",
  async (method, flag, status) => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
    vi.stubEnv("ACCOUNT_ENABLED", "true");
    vi.stubEnv("ENQUIRIES_ENABLED", flag);
    vi.mocked(forwardPrivateJson).mockClear();
    const response = await gateways[method](
      new Request("http://localhost/account/api/enquiries", {
        method,
      }) as never,
      { params: Promise.resolve({ path: ["enquiries"] }) },
    );
    expect(response.status).toBe(status);
    expect(vi.mocked(forwardPrivateJson).mock.calls.map((c) => c[1])).toEqual(
      status === 200 ? ["me/enquiries"] : [],
    );
  },
);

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
  await waitFor(() => expectFocusIn("Delete your account"));

  press("Cancel request");
  expect(
    await screen.findByText("Your deletion request was cancelled."),
  ).toBeTruthy();
  expect(calls).toContain("DELETE delete-request");
  await waitFor(() => expectFocusIn("Delete your account"));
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

it("saves a display name, and says so when it could not", async () => {
  const calls = api({ "PATCH profile": ok({ displayName: "DEMO Asha" }) });
  render(<AccountSettings links={[]} />);
  const field = await screen.findByLabelText("Display name");
  fireEvent.change(field, { target: { value: "DEMO Asha" } });
  press("Save name");
  expect(await screen.findByText("Name saved.")).toBeTruthy();
  expect(calls).toContain("PATCH profile");

  cleanup();
  api({ "PATCH profile": broken });
  render(<AccountSettings links={[]} />);
  const again = await screen.findByLabelText("Display name");
  fireEvent.change(again, { target: { value: "DEMO Ravi" } });
  press("Save name");
  expect(
    await screen.findByText("Your name was not saved. Try again."),
  ).toBeTruthy();
  expect((again as HTMLInputElement).value).toBe("DEMO Ravi");
});

it("keeps what was typed while a name was still saving", async () => {
  let answer!: (response: Response) => void;
  api({});
  const fetch = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    init?.method === "PATCH"
      ? new Promise<Response>((resolve) => (answer = resolve))
      : fetch(url, init),
  );
  render(<AccountSettings links={[]} />);
  const field = await screen.findByLabelText<HTMLInputElement>("Display name");
  fireEvent.change(field, { target: { value: "DEMO Asha" } });
  press("Save name");
  fireEvent.change(field, { target: { value: "DEMO Asha K" } });
  answer(ok({ displayName: "DEMO Asha" })());
  expect(await screen.findByText("Name saved.")).toBeTruthy();
  expect(field.value).toBe("DEMO Asha K");
});

it("has focus in the section as soon as a withdrawal is confirmed", async () => {
  api({
    "GET consents": ok([consent(ID, "Demo car")]),
    [`POST consents/${ID}/withdraw`]: ok(
      consent(ID, "Demo car", "2026-12-27T10:00:00.000Z"),
    ),
  });
  render(<AccountSettings links={[]} />);
  await screen.findByText("Demo car");
  press("Withdraw consent");
  const seen = focusWhen(() =>
    screen.queryByText("Consent for your Demo car enquiry was withdrawn."),
  );
  press("Withdraw");
  const section = screen
    .getByRole("heading", { name: "Enquiries and consent" })
    .closest("section")!;
  expect(section.contains(await seen)).toBe(true);
});

it.each([
  [
    "GET profile",
    { displayName: null },
    "Your name could not be loaded",
    "Your name",
    "Display name",
  ],
  [
    "GET enquiries",
    [],
    "Your sent enquiries are unavailable",
    "Enquiries you sent",
    "No messages sent yet",
  ],
  [
    "GET consents",
    [],
    "Your enquiries are unavailable",
    "Enquiries and consent",
    "No enquiries sent",
  ],
  [
    "GET delete-request",
    null,
    "Deletion requests are unavailable",
    "Delete your account",
    "Request account deletion",
  ],
])(
  "keeps focus on the section while %s is retried",
  async (call, data, failure, title, loaded) => {
    let attempts = 0;
    api({
      "GET enquiries": ok([]),
      [call]: () => (attempts++ ? ok(data)() : broken()),
    });
    render(<AccountSettings links={[]} showEnquiries />);
    await screen.findByText(failure);
    press("Try again");
    const heading = screen.getByRole("heading", { name: title });
    expect(document.activeElement).toBe(heading);
    await waitFor(() =>
      expect(
        screen.queryByText(loaded) ?? screen.queryByLabelText(loaded),
      ).toBeTruthy(),
    );
    expect(document.activeElement).toBe(heading);
  },
);
