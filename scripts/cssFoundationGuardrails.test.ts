import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase V4-0 CSS foundation guardrails", () => {
  it("defines legacy V3, previously missing, and V4 semantic tokens in src/tokens.css (LF)", () => {
    const tokens = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8");
    expect(tokens).not.toContain("\r\n");

    const requiredTokens = [
      // Legacy V3
      "--purple:",
      "--purple-dark:",
      "--lavender:",
      "--pink:",
      "--yellow:",
      "--green:",
      "--border:",
      "--shadow:",
      // Previously undefined variables used by src/catalogue.css
      "--muted:",
      "--accent:",
      // V4 semantic surface, text, status
      "--bg-page:",
      "--bg-surface:",
      "--text-primary:",
      "--text-secondary:",
      "--danger:",
      "--danger-bg:",
      "--success:",
      "--warning:",
      "--warning-bg:",
      // Sales channels
      "--ch-walkin:",
      "--ch-openchat:",
      "--ch-lineman:",
      "--ch-grab:",
      // Spacing scale
      "--space-1:",
      "--space-2:",
      "--space-3:",
      "--space-4:",
      "--space-5:",
      "--space-6:",
      // Radius scale
      "--radius-sm:",
      "--radius-md:",
      "--radius-lg:",
      "--radius-xl:",
      "--radius-pill:",
      // Z-index scale
      "--z-base:",
      "--z-sticky:",
      "--z-modal:",
      "--z-toast:",
    ];

    for (const token of requiredTokens) {
      expect(tokens).toContain(token);
    }
  });

  it("imports shared stylesheets deterministically in src/main.tsx in strict cascade order", () => {
    const main = readFileSync(resolve(process.cwd(), "src/main.tsx"), "utf8");
    expect(main).not.toContain("\r\n");

    const expectedOrder = [
      'import "./tokens.css";',
      'import "./styles.css";',
      'import "./product-modal.css";',
      'import "./customer.css";',
    ];

    let lastIndex = -1;
    for (const statement of expectedOrder) {
      const idx = main.indexOf(statement);
      expect(idx, `Missing import: ${statement}`).toBeGreaterThan(-1);
      expect(idx, `Out-of-order import: ${statement}`).toBeGreaterThan(lastIndex);
      lastIndex = idx;
    }

    const staffOnlyStylesheets = [
      "channel.css",
      "catalogue.css",
      "staff-ux.css",
      "report.css",
      "staff-pos-v4.css",
      "staff-catalogue-v4.css",
    ];
    for (const stylesheet of staffOnlyStylesheets) {
      expect(main).not.toContain(stylesheet);
    }
  });

  it("imports Staff-only stylesheets deterministically in src/StaffApp.tsx in strict cascade order (LF)", () => {
    const staffApp = readFileSync(
      resolve(process.cwd(), "src/StaffApp.tsx"),
      "utf8",
    );
    expect(staffApp).not.toContain("\r\n");

    const expectedOrder = [
      'import "./channel.css";',
      'import "./catalogue.css";',
      'import "./staff-ux.css";',
      'import "./report.css";',
      'import "./staff-pos-v4.css";',
      'import "./staff-catalogue-v4.css";',
    ];

    let lastIndex = -1;
    for (const statement of expectedOrder) {
      const idx = staffApp.indexOf(statement);
      expect(idx, `Missing import: ${statement}`).toBeGreaterThan(-1);
      expect(idx, `Out-of-order import: ${statement}`).toBeGreaterThan(lastIndex);
      lastIndex = idx;
    }
  });

  it("removes page-level catalogue.css import from src/pages/ProductsPage.tsx", () => {
    const productsPage = readFileSync(
      resolve(process.cwd(), "src/pages/ProductsPage.tsx"),
      "utf8",
    );
    expect(productsPage).not.toContain("catalogue.css");
  });

  it("keeps src/styles.css cleanly formatted without duplicate :root or legacy .switch rules", () => {
    const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    expect(styles).not.toContain("\r\n");
    expect(styles.split("\n").length).toBeGreaterThan(200);
    expect(styles).not.toMatch(/(?:^|\n)\s*:root\s*\{/);
    expect(styles).not.toMatch(/(?:^|\n)\s*\.switch(?:\s|[,{:])/);
  });

  it("keeps src/customer.css strictly scoped to .customer-* selectors", () => {
    const customerCss = readFileSync(
      resolve(process.cwd(), "src/customer.css"),
      "utf8",
    );
    expect(customerCss).not.toContain("\r\n");
    const selectorHeaders = [...customerCss.matchAll(/([^{}]+)\{/g)].map((m) =>
      m[1].trim(),
    );
    const classMatches = selectorHeaders.flatMap((sel) =>
      [...sel.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((m) => m[1]),
    );
    expect(classMatches.length).toBeGreaterThan(0);
    for (const cls of classMatches) {
      expect(cls.startsWith("customer-"), `Unexpected unscoped selector .${cls}`).toBe(
        true,
      );
    }
  });

  it("loads unified IBM Plex Sans Thai webfont and fixes Thai eyebrow spacing", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    expect(html).toContain("fonts.gstatic.com");
    expect(html).toContain("IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap");

    const tokens = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8");
    expect(tokens).toMatch(/--font-sans:\s*"IBM Plex Sans Thai"/);

    const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    const eyebrowMatch = styles.match(/(?:^|\n)\.eyebrow\s*\{([^}]+)\}/);
    expect(eyebrowMatch, "Missing .eyebrow rule in src/styles.css").not.toBeNull();
    const eyebrowBody = eyebrowMatch?.[1] ?? "";
    expect(eyebrowBody).toMatch(/letter-spacing:\s*0(?:\s|;|px|$)/);
    expect(eyebrowBody).not.toMatch(/letter-spacing:\s*\.?\d+(\.\d+)?em/);
  });
});
