// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { CatalogueWorkspace } from "./workspace";
import type { EditorRequest } from "./workspace";
import type { CatalogueDraftView } from "@evone/contracts";
import { emptyDocument } from "@/lib/catalogue-editor/form";
import { RequestError } from "@/components/leads/request";
const first = "27b7105e-4772-4827-b8a8-04b481e98d10",
  second = "27b7105e-4772-4827-b8a8-04b481e98d11";
function draft(id = first): CatalogueDraftView {
  const document = emptyDocument();
  document.brand = { name: "DEMO Brand", slug: "demo-brand" };
  document.model.name = id === first ? "DEMO Alpha" : "DEMO Beta";
  document.model.slug = "demo-model";
  document.variants[0]!.name = "DEMO Variant";
  document.variants[0]!.slug = "demo-variant";
  document.variants[0]!.specs.batteryKwh = 2;
  document.variants[0]!.sources = [
    {
      fieldName: "BATTERY_KWH",
      valueText: "Fictional 2 kWh battery",
      sourceUrl: "https://example.com/synthetic-source",
      sourceKind: "OTHER",
      effectiveAt: null,
    },
  ];
  return {
    id,
    document,
    version: 1,
    updatedAt: "2026-11-04T06:00:00.000Z",
    lastActorId: first,
    status: "DRAFT",
    reviewReason: null,
    modelId: null,
    isOwner: true,
    canReview: false,
    kind: "NEW",
    baseDocument: null,
    changeNote: null,
  };
}
const isList = (path: string) => /^\/drafts(\?|$)/.test(path);
const envelope = (data: unknown) => ({ data, meta: { requestId: first } });
const list = (items: CatalogueDraftView[], role = "EDITOR") =>
  envelope({
    role,
    items: items.map((item) => ({
      id: item.id,
      name: item.document.model.name,
      version: item.version,
      status: item.status,
      kind: item.kind,
    })),
    nextCursor: null,
  });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("starts empty and resets discarded new-form values", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([]));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  fireEvent.change(screen.getByLabelText(/Brand name/), {
    target: { value: "Unsaved" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add variant" }));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Remove last variant" }));
  expect(screen.queryByText("Variant 2")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add variant" }));
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  expect((screen.getByLabelText(/Brand name/) as HTMLInputElement).value).toBe(
    "",
  );
  expect(screen.queryByText("Variant 2")).toBeNull();
});
it("preserves values on failed save and resets when reopening the same saved revision", async () => {
  const saved = draft();
  const request = vi
    .fn<EditorRequest>()
    .mockImplementation((path) =>
      Promise.resolve(path === "/drafts" ? list([saved]) : envelope(saved)),
    );
  render(<CatalogueWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO Alpha/ }));
  await screen.findByDisplayValue("DEMO Alpha");
  fireEvent.change(screen.getByLabelText(/Model name/), {
    target: { value: "Unsaved edit" },
  });
  request.mockRejectedValueOnce(
    new RequestError(409, "This draft changed. Reload before continuing."),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("This draft changed. Reload before continuing.");
  expect((screen.getByLabelText(/Model name/) as HTMLInputElement).value).toBe(
    "Unsaved edit",
  );
  expect(
    screen
      .getByRole("button", { name: "Submit for review" })
      .hasAttribute("disabled"),
  ).toBe(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(
    screen.getByRole("button", { name: "Reload saved revision" }),
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText(/Model name/) as HTMLInputElement).value,
    ).toBe("DEMO Alpha"),
  );
});
it("resets review attestation and reason when switching drafts and exposes focusable sources", async () => {
  const a = {
    ...draft(),
    isOwner: false,
    status: "IN_REVIEW" as const,
    canReview: true,
  };
  const b = {
    ...draft(second),
    isOwner: false,
    status: "IN_REVIEW" as const,
    canReview: true,
  };
  const request = vi
    .fn<EditorRequest>()
    .mockImplementation((path) =>
      Promise.resolve(
        isList(path)
          ? list([a, b], "ADMIN")
          : envelope(path.endsWith(second) ? b : a),
      ),
    );
  render(<CatalogueWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO Alpha/ }));
  const checkbox = await screen.findByLabelText(/I reviewed the cited sources/);
  fireEvent.click(checkbox);
  fireEvent.change(screen.getByLabelText("Reason for requesting changes"), {
    target: { value: "For Alpha only" },
  });
  const link = screen.getByRole("link", { name: /Open Battery source/ });
  link.focus();
  expect(document.activeElement).toBe(link);
  expect(link.getAttribute("rel")).toContain("noopener");
  fireEvent.click(screen.getByRole("button", { name: /DEMO Beta/ }));
  await screen.findByDisplayValue("DEMO Beta");
  expect(
    (screen.getByLabelText(/I reviewed the cited sources/) as HTMLInputElement)
      .checked,
  ).toBe(false);
  expect(
    (screen.getByLabelText("Reason for requesting changes") as HTMLInputElement)
      .value,
  ).toBe("");
});
it("sends the clicked review decision and exact revision", async () => {
  const a = {
    ...draft(),
    isOwner: false,
    status: "IN_REVIEW" as const,
    canReview: true,
  };
  const request = vi.fn<EditorRequest>().mockImplementation((path, method) =>
    Promise.resolve(
      isList(path)
        ? list([a], "ADMIN")
        : envelope(
            method === "POST"
              ? {
                  ...a,
                  status: "PUBLISHED",
                  version: 2,
                  modelId: second,
                  canReview: false,
                }
              : a,
          ),
    ),
  );
  render(<CatalogueWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO Alpha/ }));
  fireEvent.click(await screen.findByLabelText(/I reviewed the cited sources/));
  const reason = screen.getByLabelText("Reason for requesting changes");
  fireEvent.change(reason, {
    target: { value: "Check these citations first" },
  });
  expect(fireEvent.keyDown(reason, { key: "Enter", code: "Enter" })).toBe(
    false,
  );
  expect(request.mock.calls.some((call) => call[0].endsWith("/review"))).toBe(
    false,
  );
  fireEvent.click(screen.getByRole("button", { name: "Approve and publish" }));
  await screen.findByText("Review recorded.");
  expect(request).toHaveBeenCalledWith(`/drafts/${first}/review`, "POST", {
    version: 1,
    decision: "APPROVE",
    reviewedSources: true,
  });
});
it("shows actionable initial failure and retries", async () => {
  const request = vi
    .fn<EditorRequest>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(list([]));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry drafts" }));
  await screen.findByText("No drafts yet");
});
it("shows an admin submitted drafts first, with its own empty state", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([], "ADMIN"));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByText("Nothing waiting for review");
  expect(request).toHaveBeenLastCalledWith("/drafts?status=IN_REVIEW");
  const filter = screen.getByLabelText("Status") as HTMLSelectElement;
  expect(filter.value).toBe("IN_REVIEW");
  fireEvent.change(filter, { target: { value: "" } });
  await screen.findByText("No drafts yet");
  expect(request).toHaveBeenLastCalledWith("/drafts");
});
it("does not filter an editor's drafts by default", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([]));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  expect(request.mock.calls).toEqual([["/drafts"]]);
});
it("asks before an in-app link discards typed values", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([]));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(
    <>
      <a href="/login">Manage session</a>
      <a href="/login" target="_blank">
        In a new tab
      </a>
      <CatalogueWorkspace request={request} />
    </>,
  );
  await screen.findByText("No drafts yet");
  // False when something called preventDefault, so the page stays.
  const follow = (name: string) =>
    fireEvent.click(screen.getByRole("link", { name }));
  expect(follow("Manage session")).toBe(true);
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  fireEvent.change(screen.getByLabelText(/Brand name/), {
    target: { value: "DEMO" },
  });
  expect(follow("In a new tab")).toBe(true);
  expect(follow("Manage session")).toBe(false);
  confirm.mockReturnValue(true);
  expect(follow("Manage session")).toBe(true);
  expect(confirm).toHaveBeenCalledTimes(2);
  confirm.mockRestore();
});
it("guards unsaved values and keeps them through an expired session", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([]));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  const leaving = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(leaving()).toBe(false);
  const saved = draft();
  for (const [label, value] of [
    [/Brand name/, saved.document.brand.name],
    [/Brand slug/, saved.document.brand.slug],
    [/Model name/, saved.document.model.name],
    [/Model slug/, saved.document.model.slug],
    [/Variant name/, "DEMO Variant"],
    [/Variant slug/, "demo-variant"],
  ] as const)
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  expect(leaving()).toBe(true);
  request.mockRejectedValueOnce(new RequestError(401, "Sign in required"));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  const signIn = await screen.findByRole("link", {
    name: "Sign in in a new tab",
  });
  expect(signIn.getAttribute("target")).toBe("_blank");
  expect(signIn.getAttribute("href")).toContain("next=%2Fadmin%2Fcatalogue");
  expect((screen.getByLabelText(/Model name/) as HTMLInputElement).value).toBe(
    "DEMO Alpha",
  );
  expect(leaving()).toBe(true);
});
it("links each error to its field by a readable name", async () => {
  const request = vi.fn<EditorRequest>().mockResolvedValue(list([]));
  render(<CatalogueWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  fireEvent.change(screen.getByLabelText("Battery source URL"), {
    target: { value: "not a url" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  fireEvent.click(await screen.findByRole("link", { name: "Brand name" }));
  expect(document.activeElement).toBe(screen.getByLabelText(/Brand name/));
  fireEvent.click(
    screen.getByRole("link", { name: "Variant 1 Battery source URL" }),
  );
  expect(document.activeElement).toBe(
    screen.getByLabelText("Battery source URL"),
  );
  expect(screen.queryByText(/variants\.0/)).toBeNull();
});
it("offers reload only for a version conflict", async () => {
  const saved = draft();
  const request = vi
    .fn<EditorRequest>()
    .mockImplementation((path) =>
      Promise.resolve(isList(path) ? list([saved]) : envelope(saved)),
    );
  render(<CatalogueWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO Alpha/ }));
  await screen.findByDisplayValue("DEMO Alpha");
  request.mockRejectedValueOnce(
    new RequestError(409, "This model slug is already in use"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
  await screen.findByText("This model slug is already in use");
  expect(
    screen.queryByRole("button", { name: "Reload saved revision" }),
  ).toBeNull();
});

const published = (): CatalogueDraftView => ({
  ...draft(),
  status: "PUBLISHED",
  modelId: second,
});
const note = "DEMO note: the battery figure was wrong.";
const correction = (): CatalogueDraftView => ({
  ...draft(second),
  kind: "CORRECTION",
  modelId: second,
  baseDocument: draft(second).document,
  changeNote: note,
});
/** An uncited spec: a correction could not be submitted with it, an archive can. */
function archiveRequest(): CatalogueDraftView {
  const view = { ...correction(), kind: "ARCHIVE_VARIANT" as const };
  view.document.variants[0]!.sources = [];
  view.baseDocument = null;
  return view;
}
/** Lists `listed`, opens it, and answers every write with `written`. */
async function opened(
  listed: CatalogueDraftView,
  written: CatalogueDraftView = listed,
) {
  const request = vi
    .fn<EditorRequest>()
    .mockImplementation((path, method = "GET") =>
      Promise.resolve(
        method !== "GET"
          ? envelope(written)
          : isList(path)
            ? list([listed])
            : envelope(listed),
      ),
    );
  render(<CatalogueWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO/ }));
  await screen.findByDisplayValue(listed.document.model.name);
  return request;
}
const button = (name: string) => screen.queryByRole("button", { name });
const writes = (request: ReturnType<typeof vi.fn<EditorRequest>>) =>
  request.mock.calls.filter(([, method]) => method && method !== "GET");
const input = (label: RegExp | string) =>
  screen.getByLabelText(label) as HTMLInputElement;

it("starts a correction only with a long enough note", async () => {
  const request = await opened(published(), correction());
  const noteField = screen.getByLabelText(/Note for the reviewer/);
  fireEvent.change(noteField, { target: { value: "short" } });
  fireEvent.click(screen.getByRole("button", { name: "Start correction" }));
  await screen.findByRole("alert");
  expect(noteField.getAttribute("aria-invalid")).toBe("true");
  expect(writes(request)).toHaveLength(0);

  fireEvent.change(noteField, { target: { value: note } });
  fireEvent.click(screen.getByRole("button", { name: "Start correction" }));
  await screen.findByText(/Correction started\./);
  expect(writes(request)).toEqual([
    ["/drafts", "POST", { change: "CORRECTION", modelId: second, note }],
  ]);
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: 2, name: "DEMO Beta" }),
    ),
  );
  expect(screen.getByText(`Note for the reviewer: ${note}`)).toBeTruthy();
});

it("keeps a correction's fixed values through a save and shows what changed", async () => {
  const saved = correction();
  saved.version = 2;
  saved.document.variants[0]!.specs.batteryKwh = 3;
  const request = await opened(correction(), saved);
  for (const label of [
    /Brand name/,
    /Brand slug/,
    /Model slug/,
    /Variant slug/,
  ])
    expect(input(label).readOnly).toBe(true);
  expect(input(/Model name/).readOnly).toBe(false);
  expect(button("Add variant")).toBeNull();
  expect(screen.getByText("No changes yet.")).toBeTruthy();
  expect(button("Submit for review")!.hasAttribute("disabled")).toBe(true);

  fireEvent.change(input("Battery (kWh)"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText(/Draft saved\./);
  expect(writes(request)[0]![2]).toMatchObject({
    document: {
      brand: { name: "DEMO Brand", slug: "demo-brand" },
      model: { slug: "demo-model" },
      variants: [{ slug: "demo-variant" }],
    },
  });
  expect(screen.getByText("Variant 1 Battery (kWh)")).toBeTruthy();
  expect(screen.queryByText("No changes yet.")).toBeNull();
  expect(button("Submit for review")!.hasAttribute("disabled")).toBe(false);
});

it("offers no reload when the published vehicle moved on", async () => {
  const changed = correction();
  changed.document.model.name = "DEMO Gamma";
  const request = await opened(changed);
  const stale =
    "The published vehicle changed after this correction started. Start a new correction.";
  request.mockRejectedValueOnce(new RequestError(409, stale));
  fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
  await screen.findByText(stale);
  expect(button("Reload saved revision")).toBeNull();
});

it("starts an archive request that needs no citations and cannot be edited", async () => {
  const request = await opened(published(), archiveRequest());
  fireEvent.change(screen.getByLabelText("Change type"), {
    target: { value: "ARCHIVE_VARIANT" },
  });
  expect(screen.getByText(/may include archived or renamed/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Note for the reviewer/), {
    target: { value: note },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Start archive request" }),
  );
  await screen.findByText(/Archive request started\./);
  expect(writes(request)[0]![2]).toEqual({
    change: "ARCHIVE_VARIANT",
    modelId: second,
    variantSlug: "demo-variant",
    note,
  });
  expect(button("Save draft")).toBeNull();
  expect(button("Start archive request")).toBeNull();
  expect(screen.getByText(/Asks to remove DEMO Variant/)).toBeTruthy();
  expect(button("Submit for review")!.hasAttribute("disabled")).toBe(false);
});

it("treats a rejected archive request as closed", async () => {
  await opened({
    ...archiveRequest(),
    status: "REJECTED",
    reviewReason: "DEMO: still on sale.",
  });
  expect(screen.getByText(/This request is closed\./)).toBeTruthy();
  expect(screen.getByText(/Rejected: DEMO: still on sale\./)).toBeTruthy();
  expect(button("Save draft")).toBeNull();
  expect(button("Submit for review")).toBeNull();
});

it("words the review of an archive request as a removal", async () => {
  const request = await opened({
    ...archiveRequest(),
    isOwner: false,
    status: "IN_REVIEW",
    canReview: true,
  });
  fireEvent.click(screen.getByRole("button", { name: "Approve and archive" }));
  await screen.findByText("Confirm this before approving");
  expect(button("Reject request")).toBeTruthy();
  expect(writes(request)).toHaveLength(0);
  fireEvent.click(
    screen.getByLabelText(
      "I checked that this variant should no longer be public",
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Approve and archive" }));
  await waitFor(() =>
    expect(writes(request)[0]?.[2]).toMatchObject({
      decision: "APPROVE",
      reviewedSources: true,
    }),
  );
});

it("asks before discarding a typed reviewer note", async () => {
  await opened(published());
  const noteField = () => input(/Note for the reviewer/);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  fireEvent.change(noteField(), { target: { value: note } });
  fireEvent.click(screen.getByRole("button", { name: "New draft" }));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(noteField().value).toBe(note);
  // A published entry has nothing to save or submit.
  expect(screen.queryByText(/Save before submitting/)).toBeNull();

  // Discarding by reopening the same entry must not leave the note behind.
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: /DEMO Alpha/ }));
  await waitFor(() => expect(noteField().value).toBe(""));
  confirm.mockRestore();
});

it("offers no further change from an approved archive request", async () => {
  await opened({ ...archiveRequest(), status: "PUBLISHED" });
  expect(
    screen.queryByRole("form", { name: "Change this published vehicle" }),
  ).toBeNull();
});

it("offers no variant removal on a correction", async () => {
  const view = correction();
  view.document.variants.push({
    ...structuredClone(view.document.variants[0]!),
    name: "DEMO Variant Two",
    slug: "demo-variant-two",
  });
  view.baseDocument = structuredClone(view.document);
  await opened(view);
  expect(button("Save draft")).toBeTruthy();
  expect(button("Add variant")).toBeNull();
  expect(button("Remove last variant")).toBeNull();
});

it("tells the reviewer of a correction to compare every citation", async () => {
  await opened({
    ...correction(),
    isOwner: false,
    status: "IN_REVIEW",
    canReview: true,
  });
  expect(screen.getByText(/records every citation as checked/)).toBeTruthy();
});
