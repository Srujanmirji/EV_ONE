// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ArticleWorkspace } from "./workspace";

afterEach(cleanup);
const meta = { requestId: "00000000-0000-4000-8000-000000000001" };
const list = {
  data: { role: "EDITOR", items: [], nextCursor: null },
  meta,
};

it("previews unsaved text and blocks an incomplete save", async () => {
  const request = vi.fn().mockResolvedValue(list);
  render(<ArticleWorkspace request={request} />);
  await screen.findByText("No articles yet");
  fireEvent.click(screen.getByRole("button", { name: "New article" }));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Check the highlighted fields.");
  for (const [name, value] of [
    [/^Title/, "DEMO title"],
    [/^Web address name/, "demo-title"],
    [/^Author name/, "DEMO Editor"],
    [/^Summary/, "DEMO summary"],
    [/^Article text/, "DEMO <script>text</script>"],
  ] as const)
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  const preview = screen.getByRole("region", { name: "Preview" });
  expect(preview.textContent).toContain("DEMO <script>text</script>");
  expect(preview.querySelector("script")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("", "POST", {
      document: expect.objectContaining({ slug: "demo-title", citations: [] }),
    }),
  );
});

const id = "00000000-0000-4000-8000-000000000002";
const document = {
  slug: "demo-title",
  title: "DEMO title",
  summary: "DEMO summary",
  category: "GUIDE",
  byline: "DEMO Editor",
  body: "DEMO text",
  citations: [
    {
      title: "DEMO source",
      publisher: "DEMO Publisher",
      url: "https://example.com/demo",
      checkedAt: "2026-12-01",
    },
  ],
};
const item = {
  id,
  title: document.title,
  version: 4,
  status: "PUBLISHED",
  correctionStatus: "DRAFT",
};
const view = (extra: object) => ({
  data: {
    id,
    version: 4,
    status: "PUBLISHED",
    document,
    updatedAt: "2026-12-01T00:00:00.000Z",
    publishedAt: "2026-12-01T00:00:00.000Z",
    reviewReason: null,
    correctedAt: null,
    correction: { status: "DRAFT", reason: null, document },
    isOwner: true,
    canReview: false,
    revisions: [],
    ...extra,
  },
  meta,
});
async function openArticle(extra: object) {
  const request = vi.fn(async (path: string) =>
    path === "" ? { data: { ...list.data, items: [item] }, meta } : view(extra),
  );
  render(<ArticleWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO title/ }));
  await screen.findByText("Recent revisions");
  return request;
}

it("asks what changed before a correction is submitted", async () => {
  const request = await openArticle({});
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  request.mockResolvedValueOnce(
    view({
      version: 5,
      correction: { status: "IN_REVIEW", reason: null, document },
      correctionNote: "DEMO fixed the headline.",
    }),
  );
  const submit = screen.getByRole("button", { name: "Submit for review" });
  fireEvent.click(submit);
  screen.getByText("Say what changed before submitting.");
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByLabelText(/^Correction note/), {
    target: { value: " DEMO fixed the headline. " },
  });
  fireEvent.click(submit);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/submit`, "POST", {
      version: 4,
      correctionNote: "DEMO fixed the headline.",
    }),
  );
  await screen.findByText("Submitted for a different admin to review.");
  fireEvent.click(screen.getByRole("button", { name: "New article" }));
  expect(confirm).not.toHaveBeenCalled();
  confirm.mockRestore();
});

it("has no correction note on a first submission", async () => {
  const request = await openArticle({
    status: "DRAFT",
    publishedAt: null,
    correction: null,
  });
  expect(screen.queryByLabelText(/^Correction note/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/submit`, "POST", {
      version: 4,
    }),
  );
});

it("shows the reviewer the note beside the change", async () => {
  await openArticle({
    correction: { status: "IN_REVIEW", reason: null, document },
    correctionNote: "DEMO fixed the headline.",
    isOwner: false,
    canReview: true,
  });
  expect(screen.getByRole("region", { name: "Preview" }).textContent).toContain(
    "DEMO fixed the headline.",
  );
});

it("filters the list by status and keeps the filter across pages", async () => {
  const request = vi.fn(async (path: string) => ({
    data: {
      ...list.data,
      items: path.includes("status") && !path.includes("cursor") ? [item] : [],
      nextCursor: path === "?status=IN_REVIEW" ? id : null,
    },
    meta,
  }));
  render(<ArticleWorkspace request={request} />);
  await screen.findByText("No articles yet");
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "IN_REVIEW" },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
  await screen.findByText("No articles with this status");
  expect(request).toHaveBeenLastCalledWith(`?status=IN_REVIEW&cursor=${id}`);
});

/** Whether a reload or an in-app link would leave without asking. */
function leaving() {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  const link = window.document.body.appendChild(
    window.document.createElement("a"),
  );
  link.href = "/login";
  // Read what the guard decided, then stop jsdom from navigating.
  let blocked = true;
  link.addEventListener("click", (event) => {
    blocked = false;
    event.preventDefault();
  });
  fireEvent.click(link);
  link.remove();
  confirm.mockRestore();
  return { unload: unload.defaultPrevented, link: blocked };
}

it.each([
  ["article text", /^Article text/],
  ["a correction note", /^Correction note/],
])("warns before leaving with unsaved %s", async (_, field) => {
  await openArticle({});
  expect(leaving()).toEqual({ unload: false, link: false });
  fireEvent.change(screen.getByLabelText(field), {
    target: { value: "DEMO unsaved" },
  });
  expect(leaving()).toEqual({ unload: true, link: true });
});
