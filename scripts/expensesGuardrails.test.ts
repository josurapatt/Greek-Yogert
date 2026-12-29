import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("expenses module guardrails", () => {
  it("keeps src/expenses/expenses.css strictly LF and scoped to .v4-exp-* selectors only", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/expenses/expenses.css"),
      "utf8",
    );
    expect(css).not.toContain("\r\n");
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectorHeaders = [...stripped.matchAll(/([^{}]+)\{/g)].map((m) =>
      m[1].trim(),
    );
    const classNames = selectorHeaders.flatMap((sel) =>
      [...sel.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((m) => m[1]),
    );
    expect(classNames.length).toBeGreaterThan(20);
    for (const cls of classNames) {
      expect(
        cls.startsWith("v4-exp-"),
        `Unexpected unscoped class selector .${cls} in expenses.css`,
      ).toBe(true);
    }
  });

  it("never imports or uses deleteDoc anywhere in src/expenses/expenseRepository.ts", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/expenses/expenseRepository.ts"),
      "utf8",
    );
    expect(src).not.toContain("\r\n");
    expect(src).not.toContain("deleteDoc");
  });
});
