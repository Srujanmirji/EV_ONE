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
