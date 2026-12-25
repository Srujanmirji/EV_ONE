import { fireEvent, render, screen } from "@testing-library/react-native";
import NewsScreen from "../src/app/(tabs)/news";
import CalculatorScreen from "../src/app/calculator";
import * as api from "../src/lib/api";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
afterEach(() => jest.restoreAllMocks());

const article = {
  slug: "demo",
  title: "Demo article",
  summary: "Summary",
  category: "NEWS" as const,
  byline: "Desk",
  publishedAt: "2026-12-01T00:00:00.000Z",
  correctedAt: null,
  isDemo: true,
};

it("shows loading, then items labelled as demo data, then more", async () => {
  const list = jest
    .spyOn(api, "listArticles")
    .mockResolvedValueOnce({ items: [article], next: "c" })
    .mockResolvedValueOnce({
      items: [{ ...article, slug: "two", title: "Second" }],
      next: null,
    });
  await render(<NewsScreen />);
  expect(await screen.findByText("Demo article")).toBeTruthy();
  expect(screen.getByRole("link", { name: /demo data/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Second")).toBeTruthy();
  expect(list).toHaveBeenLastCalledWith({ category: undefined }, "c");
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
});

it("shows an empty state", async () => {
  jest.spyOn(api, "listArticles").mockResolvedValue({ items: [], next: null });
  await render(<NewsScreen />);
  expect(await screen.findByText("No articles")).toBeTruthy();
});

it("shows an error and retries", async () => {
  jest
    .spyOn(api, "listArticles")
    .mockRejectedValueOnce(new Error("Could not reach EVONE."))
    .mockResolvedValueOnce({ items: [article], next: null });
  await render(<NewsScreen />);
  await fireEvent.press(
    await screen.findByRole("button", { name: "Try again" }),
  );
  expect(await screen.findByText("Demo article")).toBeTruthy();
});

it("validates the calculator before calling the API", async () => {
  const estimate = jest.spyOn(api, "estimateSavings");
  await render(<CalculatorScreen />);
  await fireEvent.press(
    screen.getByRole("button", { name: "Calculate estimate" }),
  );
  expect(screen.getAllByText("Enter a number.")).toHaveLength(5);
  expect(estimate).not.toHaveBeenCalled();
});
