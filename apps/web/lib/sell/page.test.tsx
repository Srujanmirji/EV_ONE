import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import SellPage from "../../app/sell/page";

vi.mock("./config", () => ({ sellEnabled: () => true }));
vi.mock("../../components/sell/session", () => ({ SellerSession: () => null }));

describe("/sell copy", () => {
  // The same page serves hosted services, where approved listings are public.
  it("does not call itself a demo or say listings are never public", async () => {
    const html = renderToStaticMarkup(
      await SellPage({ searchParams: Promise.resolve({}) }),
    );
    expect(html).not.toMatch(/local demo|demo wizard|no [^.]*public listing/i);
    expect(html).toContain("published only if approved");
  });
});
