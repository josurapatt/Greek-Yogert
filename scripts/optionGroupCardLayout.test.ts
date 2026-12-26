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

describe("availability card CSS layout regression", () => {
  it("uses a spacious responsive grid and prevents text overlap inside .availability-card", () => {
    const staffUxCss = readFileSync(
      resolve(process.cwd(), "src/staff-ux.css"),
      "utf8",
    );

    const gridRule = staffUxCss.match(
      /\.availability-grid\s*\{([^}]+)\}/,
    )?.[1];
    expect(gridRule).toBeTruthy();
    expect(gridRule).toContain(
      "grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr))",
    );

    const emojiRule = staffUxCss.match(
      /\.availability-emoji\s*\{([^}]+)\}/,
    )?.[1];
    expect(emojiRule).toBeTruthy();
    expect(emojiRule).toContain("width: 44px");
    expect(emojiRule).toContain("flex-shrink: 0");

    const infoRule = staffUxCss.match(
      /\.availability-product-info\s*\{([^}]+)\}/,
    )?.[1];
    expect(infoRule).toBeTruthy();
    expect(infoRule).toContain("flex: 1 1 0");
    expect(infoRule).toContain("min-width: 0");

    const textRule = staffUxCss.match(
      /\.availability-product-info\s*>\s*div,\s*\.availability-choice-info\s*\{([^}]+)\}/,
    )?.[1];
    expect(textRule).toBeTruthy();
    expect(textRule).toContain("flex: 1 1 0");
    expect(textRule).toContain("min-width: 0");

    expect(staffUxCss).toMatch(
      /\.availability-product-info\s*>\s*div\s*strong[\s\S]*?overflow-wrap:\s*break-word/,
    );
    expect(staffUxCss).toMatch(
      /\.availability-product-action\s*\{[^}]*flex-shrink:\s*0/,
    );
  });

  it("hardens .switch CSS for iPadOS Safari touch targets and disabled state", () => {
    const catalogueCss = readFileSync(
      resolve(process.cwd(), "src/catalogue.css"),
      "utf8",
    );
    const staffUxCss = readFileSync(
      resolve(process.cwd(), "src/staff-ux.css"),
      "utf8",
    );

    const switchRule = staffUxCss.match(/\.switch\s*\{([^}]+)\}/)?.[1];
    expect(switchRule).toBeTruthy();
    expect(switchRule).toContain("position: relative");
    expect(switchRule).toContain("min-height: 44px");
    expect(switchRule).toContain("touch-action: manipulation");
    expect(switchRule).toContain("cursor: pointer");

    const switchInputRule = staffUxCss.match(
      /\.switch input\s*\{([^}]+)\}/,
    )?.[1];
    expect(switchInputRule).toBeTruthy();
    expect(switchInputRule).toContain("position: absolute");
    expect(switchInputRule).toContain("inset: 0");
    expect(switchInputRule).toContain("width: 100%");
    expect(switchInputRule).toContain("height: 100%");

    const switchDisabledRule = staffUxCss.match(
      /\.switch input:disabled \+ span\s*\{([^}]+)\}/,
    )?.[1];
    expect(switchDisabledRule).toBeTruthy();
    expect(switchDisabledRule).toContain("opacity: 0.5");

    expect(catalogueCss).not.toMatch(/\.switch input\s*\{[^}]*width:\s*auto/);
  });
});
