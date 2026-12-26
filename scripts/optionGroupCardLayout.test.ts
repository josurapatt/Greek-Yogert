import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("option group card CSS layout regression", () => {
  it("keeps .catalogue-group-card as a vertical flex stack with no multi-column grid override", () => {
    const catalogueCss = readFileSync(
      resolve(process.cwd(), "src/catalogue.css"),
      "utf8",
    );
    const staffUxCss = readFileSync(
      resolve(process.cwd(), "src/staff-ux.css"),
      "utf8",
    );

    const baseCardRule = catalogueCss.match(
      /\.catalogue-group-card\s*\{([^}]+)\}/,
    )?.[1];
    expect(baseCardRule).toBeTruthy();
    expect(baseCardRule).toContain("display: flex");
    expect(baseCardRule).toContain("flex-direction: column");
    expect(baseCardRule).not.toContain("grid-template-columns");
    expect(catalogueCss).not.toMatch(
      /@media[^{]*\{[\s\S]*?\.catalogue-group-card\s*\{[^}]*grid-template-columns/,
    );

    const expandedCardRule = staffUxCss.match(
      /\.catalogue-group-card\.catalogue-group-card-expanded\s*\{([^}]+)\}/,
    )?.[1];
    expect(expandedCardRule).toContain("display: flex");
    expect(expandedCardRule).toContain("flex-direction: column");
    expect(staffUxCss).toMatch(
      /\.catalogue-group-card-top\s*\{[^}]*flex-wrap:\s*wrap/,
    );
  });
});
