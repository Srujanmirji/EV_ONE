import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import ArticlesPage from "@/app/admin/articles/page";
import AuditPage from "@/app/admin/audit/page";
import CataloguePage from "@/app/admin/catalogue/page";
import ListingsPage from "@/app/admin/listings/page";
import ProductsPage from "@/app/admin/products/page";
import VerificationsPage from "@/app/admin/verifications/page";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["ARTICLE_EDITOR_ENABLED", ArticlesPage],
  ["AUDIT_ADMIN_ENABLED", AuditPage],
  ["CATALOGUE_EDITOR_ENABLED", CataloguePage],
  ["LISTING_REVIEW_ENABLED", ListingsPage],
  ["PRODUCT_ADMIN_ENABLED", ProductsPage],
  ["VERIFICATION_ADMIN_ENABLED", VerificationsPage],
])("does not call a hosted workspace local (%s)", (flag, Page) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("AUTH_ENABLED", "true");
  vi.stubEnv("AUTH_PUBLIC_ORIGIN", "https://staging.example.test");
  vi.stubEnv(flag, "true");
  expect(renderToStaticMarkup(<Page />)).not.toMatch(/\blocal\b/i);
});
