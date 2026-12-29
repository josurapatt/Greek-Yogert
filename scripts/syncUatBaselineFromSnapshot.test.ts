import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPublicProjection } from "../src/publicProjection";
import type {
  OptionGroup,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
} from "../src/types";

interface UatBaselineSnapshot {
  schemaVersion: number;
  source: string;
  exportedAt: string;
  products: Product[];
  optionGroups: OptionGroup[];
  promotions: PromotionsSettings;
  packagingPricing: SeparatedPackagingPricing;
}

const snapshotText = readFileSync(
  "scripts/fixtures/uat-baseline-catalogue-snapshot.json",
  "utf8",
);
const snapshot = JSON.parse(snapshotText) as UatBaselineSnapshot;

describe("UAT baseline sanitized catalogue snapshot", () => {
  it("contains zero forbidden private keys and zero email matches", () => {
    for (const forbidden of ["orders", "users", "customerOrderRequests"]) {
      expect(snapshot).not.toHaveProperty(forbidden);
    }
    expect(snapshotText).not.toMatch(
      /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
    );
  });

  it("has 21 products (19 active, 2 inactive), 4 optionGroups, and 29 choices", () => {
    expect(snapshot.products).toHaveLength(21);
    expect(snapshot.products.filter((product) => product.active)).toHaveLength(
      19,
    );
    expect(
      snapshot.products.filter((product) => !product.active),
    ).toHaveLength(2);
    expect(snapshot.optionGroups).toHaveLength(4);
    const totalChoices = snapshot.optionGroups.reduce(
      (total, group) => total + (group.choices?.length ?? 0),
      0,
    );
    expect(totalChoices).toBe(29);
  });

  it("has valid promotions and packagingPricing settings", () => {
    expect(snapshot.promotions).toBeTruthy();
    expect(snapshot.promotions.storePromotion).toBeTruthy();
    expect(typeof snapshot.promotions.storePromotion.enabled).toBe("boolean");
    expect(snapshot.promotions.storePromotion.channels).toBeTruthy();
    expect(snapshot.packagingPricing).toBeTruthy();
    expect(Number.isFinite(snapshot.packagingPricing.walkInQr)).toBe(true);
    expect(Number.isFinite(snapshot.packagingPricing.lineman)).toBe(true);
    expect(Number.isFinite(snapshot.packagingPricing.grab)).toBe(true);
  });

  it("projects to V3 public baseline with 21 menu items and 4 option groups", () => {
    const projection = buildPublicProjection(
      snapshot.products,
      {},
      snapshot.optionGroups,
      snapshot.promotions,
      snapshot.packagingPricing,
    );
    expect(projection.control.schemaVersion).toBe(3);
    expect(Object.keys(projection.menu)).toHaveLength(21);
    expect(Object.keys(projection.optionGroups)).toHaveLength(4);
    expect(projection.promotions.storePromotion?.enabled).toBe(true);
    expect(projection.packagingPricing.walkInQr).toBe(0);
  });
});

describe("syncUatBaselineFromSnapshot boundary guardrails", () => {
  const source = readFileSync(
    "scripts/syncUatBaselineFromSnapshot.mjs",
    "utf8",
  ).replace(/\r\n?/g, "\n");

  it("locks strictly to isolated UAT and rejects Production", () => {
    expect(source).toContain(
      'const ALLOWED_UAT_PROJECT = "greek-yogert-customer-uat-2026"',
    );
    expect(source).toContain('const FORBIDDEN_PROD_PROJECT = "greek-yogert"');
    expect(source).toContain("projectId !== ALLOWED_UAT_PROJECT");
    expect(source).toContain("projectId === FORBIDDEN_PROD_PROJECT");
  });

  it("checks credential project_id and service-account principal", () => {
    expect(source).toContain("cred.project_id !== ALLOWED_UAT_PROJECT");
    expect(source).toContain("cred.project_id === FORBIDDEN_PROD_PROJECT");
    expect(source).toContain("cred.client_email.endsWith(");
    expect(source).toContain(
      "@${ALLOWED_UAT_PROJECT}.iam.gserviceaccount.com",
    );
  });

  it("preserves users and customerOrdering while wiping stale operational data", () => {
    expect(source).toContain('doc.id !== "customerOrdering"');
    expect(source).toContain("settings/customerOrdering");
    expect(source).toContain("publicSettings/customerOrdering");
    expect(source).not.toMatch(/deleteCollectionInChunks\(db,\s*db\.collection\("users"\)/);
    expect(source).not.toMatch(
      /\.doc\(["'](?:public)?settings\/customerOrdering["']\)\.delete/,
    );
  });

  it("deletes orders and customerOrderRequests including items and itemGroups", () => {
    expect(source).toContain(
      'deleteCollectionInChunks(db, db.collection("orders"))',
    );
    expect(source).toContain(
      'db.collection("customerOrderRequests").listDocuments()',
    );
    expect(source).toContain('reqRef.collection("items")');
    expect(source).toContain('reqRef.collection("itemGroups")');
    expect(source).toContain("deletedCustomerOrderRequests");
  });

  it("verifies read-back counts and preserves users", () => {
    expect(source).toContain(
      "verifiedProducts.size === snapshot.products.length",
    );
    expect(source).toContain(
      "verifiedOptionGroups.size === snapshot.optionGroups.length",
    );
    expect(source).toContain("verifiedChoices === expectedTotalChoices");
    expect(source).toContain("orders.size === 0");
    expect(source).toContain("customerOrderRequests.size === 0");
    expect(source).toContain("users.size > 0");
    expect(source).toContain('step: "verified-uat-baseline"');
  });
});

describe("Sync Customer QR UAT Baseline workflow guardrails", () => {
  const workflow = readFileSync(
    ".github/workflows/sync-customer-qr-uat-baseline.yml",
    "utf8",
  ).replace(/\r\n?/g, "\n");

  it("is bound to the isolated UAT environment and exact project", () => {
    expect(workflow).toContain("name: Sync Customer QR UAT Baseline");
    expect(workflow).toContain("environment: customer-qr-uat");
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" = "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" != "greek-yogert"',
    );
    expect(workflow).toContain(
      'test "$VITE_FIREBASE_PROJECT_ID" = "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain(
      'test "$VITE_FIREBASE_PROJECT_ID" != "greek-yogert"',
    );
  });

  it("uses isolated UAT Firebase config and canonical production rules", () => {
    expect(workflow).toContain("firebase.customer-uat.json");
    expect(workflow).toContain("firestore.production.rules");
    expect(workflow).toContain(
      "config.firestore?.rules !== 'firestore.production.rules'",
    );
    expect(workflow).toContain("config.hosting.public !== 'dist'");
    expect(workflow).toContain("config.functions || config.database || config.storage");
    expect(workflow).toContain("--only firestore:rules,firestore:indexes");
    expect(workflow).toContain("--only hosting");
  });

  it("never references Production secret names", () => {
    expect(workflow).not.toContain("secrets.FIREBASE_PROJECT_ID");
    expect(workflow).not.toContain("secrets.FIREBASE_SERVICE_ACCOUNT_JSON");
    expect(workflow).not.toContain("secrets.VITE_FIREBASE_");
    const secretReferences = [
      ...workflow.matchAll(/secrets\.([A-Za-z0-9_]+)/g),
    ].map((match) => match[1]);
    expect(secretReferences.length).toBeGreaterThan(0);
    expect(
      secretReferences.every((name) =>
        name.startsWith("CUSTOMER_UAT_FIREBASE_"),
      ),
    ).toBe(true);
  });

  it("enforces Projection V3 idempotency and exact baseline counts", () => {
    expect(workflow).toContain("d.writeCount !== 0");
    expect(workflow).toContain("d.schemaVersion !== 3");
    expect(workflow).toContain("d.source.products !== 21");
    expect(workflow).toContain("d.source.persistedOptionGroups !== 4");
    expect(workflow).toContain("d.publicTarget.existingMenuDocuments !== 21");
    expect(workflow).toContain("d.publicTarget.currentOptionGroups.length !== 4");
    expect(workflow).toContain("d.publicTarget.staleDocuments.length !== 0");
    expect(workflow).toContain("d.publicTarget.staleOptionGroups.length !== 0");
    expect(workflow).toContain("d.publicTarget.promotions !== 'current'");
    expect(workflow).toContain("d.publicTarget.packagingPricing !== 'current'");
    expect(workflow).toContain("d.publicTarget.availability !== 'current'");
    expect(workflow).toContain("d.publicTarget.requestPolicy !== 'current'");
    expect(workflow).toContain("d.publicTarget.control !== 'current'");
  });
});
