import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function normalizeInspectedText(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

function readWorkflow(path: string) {
  return normalizeInspectedText(readFileSync(path, "utf8"));
}

const ciWorkflow = readWorkflow(".github/workflows/ci.yml");
const deployFirebaseWorkflow = readWorkflow(
  ".github/workflows/deploy-firebase.yml",
);
const uatPreviewWorkflow = readWorkflow(
  ".github/workflows/deploy-uat-preview.yml",
);
const validatorSource = normalizeInspectedText(
  readFileSync("scripts/validateAppCheckBundle.mjs", "utf8"),
);

const deployBuildStep = deployFirebaseWorkflow.slice(
  deployFirebaseWorkflow.indexOf("Build production app"),
  deployFirebaseWorkflow.indexOf("Prepare Firebase service-account credentials"),
);

describe("App Check workflow boundary", () => {
  it("retires the obsolete App Check monitoring workflow and WP3 harness", () => {
    expect(
      existsSync(".github/workflows/app-check-monitoring-uat.yml"),
    ).toBe(false);
    expect(existsSync("scripts/wp3BrowserUat.mjs")).toBe(false);
  });

  it("keeps CI production App Check disabled and validated", () => {
    expect(ciWorkflow).toContain("VITE_APP_ENVIRONMENT: production");
    expect(ciWorkflow).toContain(
      "node scripts/validateAppCheckBundle.mjs --mode production-disabled --dist dist",
    );
    expect(ciWorkflow).not.toContain("VITE_FIREBASE_APP_CHECK_DEBUG");
    expect(ciWorkflow).not.toContain("VITE_FIREBASE_APP_CHECK_SITE_KEY");
  });

  it("keeps Production deployment Hosting-only with no App Check enablement", () => {
    expect(deployFirebaseWorkflow).toContain("--only hosting");
    expect(deployFirebaseWorkflow).not.toMatch(
      /--only\s+(?:firestore|functions|database|storage|appcheck)/i,
    );
    expect(deployFirebaseWorkflow).toContain(
      "VITE_APP_ENVIRONMENT: production",
    );
    expect(deployFirebaseWorkflow).not.toContain("VITE_FIREBASE_APP_CHECK_");
    expect(deployFirebaseWorkflow).not.toMatch(/app-check.*enforc|appcheck.*enforc/i);
    expect(deployFirebaseWorkflow).not.toMatch(/billing|blaze|cloud functions|cloud run/i);
    expect(deployBuildStep).not.toContain("VITE_FIREBASE_APP_CHECK_");
  });

  it("never enables App Check in the isolated UAT preview build", () => {
    expect(uatPreviewWorkflow).not.toContain("VITE_FIREBASE_APP_CHECK_DEBUG");
    expect(uatPreviewWorkflow).not.toContain(
      "VITE_FIREBASE_APP_CHECK_SITE_KEY",
    );
    expect(uatPreviewWorkflow).not.toMatch(
      /app-check.*enforc|appcheck.*enforc/i,
    );
  });

  it("supports all required bundle validation modes", () => {
    expect(validatorSource).toContain('"normal-uat"');
    expect(validatorSource).toContain('"production-disabled"');
    expect(validatorSource).toContain('"release-rehearsal"');
  });
});

describe("App Check workflow source-inspection line endings", () => {
  it.each(["\n", "\r\n", "\r"])(
    "normalizes workflow input with %j line endings",
    (lineEnding) => {
      const source = [
        "VITE_APP_ENVIRONMENT: production",
        "node scripts/validateAppCheckBundle.mjs --mode production-disabled --dist dist",
      ].join(lineEnding);

      const normalized = normalizeInspectedText(source);

      expect(normalized).not.toContain("\r");
      expect(normalized).toContain("VITE_APP_ENVIRONMENT: production");
      expect(normalized).toContain(
        "node scripts/validateAppCheckBundle.mjs --mode production-disabled --dist dist",
      );
    },
  );
});
