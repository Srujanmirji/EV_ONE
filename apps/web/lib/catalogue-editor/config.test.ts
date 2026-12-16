import { it, expect } from "vitest";
import { catalogueEditorEnabled } from "./config";
it("requires both development flags", () => {
  const enabled = {
    NODE_ENV: "development",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    CATALOGUE_EDITOR_ENABLED: "true",
  };
  expect(catalogueEditorEnabled(enabled)).toBe(true);
  expect(catalogueEditorEnabled({ ...enabled, NODE_ENV: "production" })).toBe(
    false,
  );
  expect(
    catalogueEditorEnabled({ ...enabled, LOCAL_EMAIL_AUTH_ENABLED: "false" }),
  ).toBe(false);
  expect(
    catalogueEditorEnabled({ ...enabled, CATALOGUE_EDITOR_ENABLED: undefined }),
  ).toBe(false);
});
