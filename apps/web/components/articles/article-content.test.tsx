// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ArticleContent } from "./article-content";

afterEach(cleanup);

it("shows markup as text and lists sources", () => {
  const { container } = render(
    <ArticleContent
      body={"DEMO one.\n\n<img src=x onerror=alert(1)>"}
      citations={[
        {
          title: "DEMO source",
          publisher: "DEMO Publisher",
          url: "https://example.com/demo",
          checkedAt: "2026-12-01",
        },
      ]}
    />,
  );
  expect(container.querySelector("img")).toBeNull();
  screen.getByText("<img src=x onerror=alert(1)>");
  expect(
    screen.getByRole("link", { name: "DEMO source" }).getAttribute("href"),
  ).toBe("https://example.com/demo");
});
