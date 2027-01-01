import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflowPath = ".github/workflows/deploy-uat-preview.yml";
const workflow = readFileSync(workflowPath, "utf8").replace(/\r\n?/g, "\n");
const firebaseConfig = JSON.parse(
  readFileSync("firebase.customer-uat.json", "utf8"),
) as {
  hosting?: {
    public?: string;
    rewrites?: Array<{ source?: string; destination?: string }>;
  };
};

function stepSections(value: string) {
  return value.split(/\n {6}- /).slice(1);
}

function runScriptsFor(value: string) {
  return stepSections(value)
    .filter((step) => step.includes("\n        run:") || step.startsWith("run:"))
    .map((step) => {
      const runStart = step.indexOf("run:");
      return step.slice(runStart);
    })
    .join("\n");
}

const runScripts = runScriptsFor(workflow);
const previewDeployment = workflow.slice(
  workflow.indexOf("Deploy Hosting-only preview channel on UAT"),
  workflow.indexOf("Clean up temporary UAT credentials"),
);

describe("Customer QR UAT Hosting preview workflow", () => {
  it("retires the obsolete WP3 workflow and harness", () => {
    expect(existsSync(".github/workflows/deploy-customer-qr-uat.yml")).toBe(
      false,
    );
    expect(existsSync("scripts/wp3BrowserUat.mjs")).toBe(false);
    expect(existsSync(workflowPath)).toBe(true);
  });

  it("is triggered by same-repo pull requests to main and manual dispatch", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("pull_request:");
    expect(workflow).toMatch(/branches:\s*\n\s*- main\b/);
    expect(workflow).toContain(
      "github.event.pull_request.head.repo.full_name == github.repository",
    );
  });

  it("uses the isolated UAT environment and never the Production environment", () => {
    expect(workflow).toContain("environment: customer-qr-uat");
    expect(workflow).not.toMatch(/environment:\s*production\b/);
  });

  it("hard-binds to the isolated UAT project and rejects Production", () => {
    expect(workflow).toContain(
      'test "$VITE_FIREBASE_PROJECT_ID" = "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain(
      'test "$VITE_FIREBASE_PROJECT_ID" != "greek-yogert"',
    );
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" = "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain(
      'test "$CUSTOMER_UAT_FIREBASE_PROJECT_ID" != "greek-yogert"',
    );
    expect(workflow).toContain(
      "c.project_id !== 'greek-yogert-customer-uat-2026' || c.project_id === 'greek-yogert'",
    );

    for (const secret of [
      "CUSTOMER_UAT_FIREBASE_API_KEY",
      "CUSTOMER_UAT_FIREBASE_AUTH_DOMAIN",
      "CUSTOMER_UAT_FIREBASE_PROJECT_ID",
      "CUSTOMER_UAT_FIREBASE_STORAGE_BUCKET",
      "CUSTOMER_UAT_FIREBASE_MESSAGING_SENDER_ID",
      "CUSTOMER_UAT_FIREBASE_APP_ID",
      "CUSTOMER_UAT_FIREBASE_SERVICE_ACCOUNT_JSON",
    ]) {
      expect(workflow).toContain(`secrets.${secret}`);
    }
  });

  it("deploys Hosting-only preview channels and forbids other Firebase resources", () => {
    expect(previewDeployment).toContain("hosting:channel:deploy");
    expect(previewDeployment).toContain("--config firebase.customer-uat.json");
    expect(previewDeployment).toContain("--no-authorized-domains");
    expect(previewDeployment).toContain(
      "if (!config.hosting || config.functions || config.database || config.storage)",
    );
    expect(workflow).not.toContain("firestore:rules");
    expect(workflow).not.toContain("firestore:indexes");
    expect(workflow).not.toContain("storage:rules");
    expect(workflow).not.toContain("functions:");
    expect(workflow).not.toMatch(
      /--only\s+(?:firestore|storage|functions|database)/i,
    );
  });

  it("verifies HTTP 200 on Staff and Customer routes of the preview", () => {
    expect(previewDeployment).toContain('curl -sfI "$preview_url/"');
    expect(previewDeployment).toContain('curl -sfI "$preview_url/order"');
  });

  it("matches the isolated UAT Firebase config for a single Hosting build", () => {
    expect(firebaseConfig.hosting?.public).toBe("dist");
    expect(firebaseConfig.hosting?.rewrites).toContainEqual({
      source: "**",
      destination: "/index.html",
    });
  });

  it("does not print encrypted secret values", () => {
    expect(runScripts).not.toContain("secrets.");
    expect(runScripts).not.toMatch(
      /echo\s+["']?\$(?:CUSTOMER_UAT_FIREBASE_SERVICE_ACCOUNT_JSON|GOOGLE_APPLICATION_CREDENTIALS)/,
    );
    expect(runScripts).not.toContain('cat "$GOOGLE_APPLICATION_CREDENTIALS"');
  });

  it("always cleans up temporary credential files", () => {
    const cleanupIndex = workflow.indexOf(
      "Clean up temporary UAT credentials",
    );
    expect(cleanupIndex).toBeGreaterThan(
      workflow.indexOf("Deploy Hosting-only preview channel on UAT"),
    );
    const cleanupStep = workflow.slice(cleanupIndex);
    expect(cleanupStep).toContain("if: always()");
    expect(cleanupStep).toContain("rm -f");
    expect(cleanupStep).toContain("customer-uat-service-account.json");
  });
});
