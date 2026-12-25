import { readFileSync } from "node:fs";
import { join } from "node:path";
import { colors } from "../src/lib/theme";

it("uses the web app's colour tokens", () => {
  const css = readFileSync(
    join(__dirname, "../../../packages/ui/src/tokens.css"),
    "utf8",
  );
  for (const [name, value] of Object.entries(colors))
    expect(css).toContain(`--color-${name}: ${value};`);
});
