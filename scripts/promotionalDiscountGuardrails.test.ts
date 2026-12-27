import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("promotional discount CSS & UAT workflow guardrails", () => {
  it("preserves PR #36 .switch rules and defines promotional price styles", () => {
    const customerCss = readFileSync("src/customer.css", "utf8");
    const staffCss = readFileSync("src/staff-ux.css", "utf8");
    const catalogueCss = readFileSync("src/catalogue.css", "utf8");

    expect(customerCss).toContain(".customer-price-group");
    expect(customerCss).toContain(".customer-price-original");
    expect(customerCss).toContain(".customer-price-discounted");
    expect(staffCss).toContain(".promo-modal");
    expect(catalogueCss).not.toMatch(/\.switch\s+input\s*\{\s*width:\s*auto/);
    expect(staffCss).toMatch(/\.switch\s+input\s*\{[^}]*z-index:\s*2/);
    expect(staffCss).toMatch(/\.switch\s+span\s*\{[^}]*pointer-events:\s*none/);
  });

  it("pins the UAT preview workflow strictly to greek-yogert-customer-uat-2026", () => {
    const workflow = readFileSync(
      ".github/workflows/deploy-promotional-discount-uat-preview.yml",
      "utf8",
    );
    expect(workflow).toContain("greek-yogert-customer-uat-2026");
    expect(workflow).toContain('!= "greek-yogert"');
    expect(workflow).toContain("firebase.promotional-uat.json");
    expect(workflow).toContain("firestore.promotional-uat.rules");
    expect(workflow).not.toContain("firestore.production.rules");
  });

  it("promotes identical validated rules to firestore.production.rules while keeping firebase.json pinned", () => {
    const uatRules = readFileSync("firestore.promotional-uat.rules", "utf8");
    const prodRules = readFileSync("firestore.production.rules", "utf8");
    const firebaseJson = readFileSync("firebase.json", "utf8");
    const prodRulesJson = readFileSync("firebase.production-rules.json", "utf8");

    expect(prodRules).not.toContain("\r\n");
    expect(prodRules).toBe(uatRules);

    for (const token of [
      "match /publicSettings/promotions",
      "validPublicPromotions",
      "validCustomerItemPromo",
      "validAppliedPromotion",
      "value.channel == 'walkInQr'",
      "match /publicSettings/packagingPricing",
      "validPublicPackagingPricing",
    ]) {
      expect(prodRules).toContain(token);
      expect(uatRules).toContain(token);
    }

    expect(firebaseJson).toContain('"firestore.production.rules"');
    expect(prodRulesJson).toContain('"firestore.production.rules"');
  });
});
