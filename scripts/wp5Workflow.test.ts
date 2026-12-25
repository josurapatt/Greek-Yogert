import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  ".github/workflows/full-isolated-production-release-rehearsal.yml",
  "utf8",
);
const productionWorkflow = readFileSync(
  ".github/workflows/deploy-firebase.yml",
  "utf8",
);

describe("WP5 isolated release workflow", () => {
  it("is Draft-PR/manual controlled with concurrency and the UAT environment", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("github.event.pull_request.draft == true");
    expect(workflow).toContain("concurrency:");
    expect(workflow).toContain("environment: customer-qr-uat");
    expect(workflow).not.toContain("environment: production");
  });

  it("hard-requires isolated UAT and explicitly rejects Production", () => {
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" = "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" != "greek-yogert"',
    );
    expect(workflow).toContain(
      'test "$VITE_FIREBASE_PROJECT_ID" = "$CUSTOMER_UAT_FIREBASE_PROJECT_ID"',
    );
    expect(workflow).not.toContain("secrets.FIREBASE_SERVICE_ACCOUNT_JSON");
    expect(workflow).not.toContain("secrets.FIREBASE_PROJECT_ID");
  });

  it("keeps the shared designated-Staff browser harness bound to the release artifact", () => {
    expect(workflow).toContain(
      "CUSTOMER_UAT_EXPECTED_APP_ENVIRONMENT: release-rehearsal",
    );
  });

  it("deploys only exact Rules, indexes, or Hosting scopes", () => {
    const onlyScopes = [...workflow.matchAll(/--only ([^\s]+)(?:\s|$)/g)].map(
      (match) => match[1],
    );
    expect(onlyScopes.length).toBeGreaterThan(0);
    expect(
      onlyScopes.every((scope) =>
        ["firestore:rules,firestore:indexes", "hosting"].includes(scope),
      ),
    ).toBe(true);
  });

  it("keeps the Production workflow Customer-QR-enabled and Hosting-only", () => {
    expect(productionWorkflow).toContain('VITE_CUSTOMER_QR_ENABLED: "true"');
    expect(productionWorkflow).not.toContain(
      'VITE_CUSTOMER_QR_ENABLED: "false"',
    );
    expect(productionWorkflow).toContain("--only hosting");
  });

  it("points firebase.json at the hardened canonical Production rules", () => {
    const firebaseConfig = JSON.parse(readFileSync("firebase.json", "utf8")) as {
      firestore?: { rules?: string };
    };
    expect(firebaseConfig.firestore?.rules).toBe("firestore.production.rules");
    expect(firebaseConfig.firestore?.rules).not.toBe("firestore.rules");
  });
});
