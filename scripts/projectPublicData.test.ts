import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("offline public projection overflow guard", () => {
  it("fails before producing a partial write plan for 51 private Choices", () => {
    let failure: { stderr?: Buffer; stdout?: Buffer } | undefined;
    try {
      execFileSync(
        process.execPath,
        [
          "scripts/runPublicProjection.mjs",
          "--offline",
          "--baseline",
          "overflow",
        ],
        {
          cwd: process.cwd(),
          encoding: "buffer",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (cause) {
      failure = cause as { stderr?: Buffer; stdout?: Buffer };
    }

    expect(failure).toBeDefined();
    const output = Buffer.concat([
      failure?.stdout ?? Buffer.alloc(0),
      failure?.stderr ?? Buffer.alloc(0),
    ]).toString();
    expect(output).toMatch(
      /Option group .+ exceeds the maximum of 50 choices\./,
    );
    expect(output).not.toContain("writeCount");
    expect(output).not.toContain("publicTarget");
  }, 15_000);

  it("reports every product catalogue mismatch before throwing in dry-run mode", () => {
    let failure: { stderr?: Buffer; stdout?: Buffer } | undefined;
    try {
      execFileSync(
        process.execPath,
        [
          "scripts/runPublicProjection.mjs",
          "--offline",
          "--baseline",
          "mismatch",
        ],
        {
          cwd: process.cwd(),
          encoding: "buffer",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (cause) {
      failure = cause as { stderr?: Buffer; stdout?: Buffer };
    }

    expect(failure).toBeDefined();
    const output = Buffer.concat([
      failure?.stdout ?? Buffer.alloc(0),
      failure?.stderr ?? Buffer.alloc(0),
    ]).toString();
    expect(output).toContain('"status": "dry-run-catalogue-mismatches"');
    expect(output).toContain('"mismatchCount": 2');
    expect(output).toContain('"productId": "plain-granola"');
    expect(output).toContain('"อัลมอนด์"');
    expect(output).toContain('"productId": "size-s"');
    expect(output).toContain('"unknown-topping"');
    expect(output).not.toContain("writeCount");
    expect(output).not.toContain("publicTarget");
  }, 15_000);
});

describe("Production public projection apply guards", () => {
  const runProjection = (args: string[]) => {
    try {
      execFileSync(process.execPath, ["scripts/runPublicProjection.mjs", ...args], {
        cwd: process.cwd(),
        encoding: "buffer",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return "";
    } catch (cause) {
      const failure = cause as { stderr?: Buffer; stdout?: Buffer };
      return Buffer.concat([
        failure.stdout ?? Buffer.alloc(0),
        failure.stderr ?? Buffer.alloc(0),
      ]).toString();
    }
  };

  it("requires --expected-fingerprint for Production apply instead of unconditionally blocking", () => {
    const output = runProjection([
      "--project",
      "greek-yogert",
      "--mode",
      "apply",
    ]);
    expect(output).toContain("Apply requires --expected-fingerprint");
    expect(output).not.toContain(
      "Catalogue projection apply is forbidden for Production",
    );
  }, 15_000);

  it("requires --confirm APPLY_PUBLIC_PROJECTION for Production apply", () => {
    const output = runProjection([
      "--project",
      "greek-yogert",
      "--mode",
      "apply",
      "--expected-fingerprint",
      "cc3-test",
    ]);
    expect(output).toContain("Apply requires --confirm APPLY_PUBLIC_PROJECTION");
  }, 15_000);

  it("keeps expected_fingerprint optional for dry-run and required for apply in the Production workflow", () => {
    const workflow = readFileSync(
      ".github/workflows/project-production-public-data.yml",
      "utf8",
    );
    expect(workflow).toMatch(
      /expected_fingerprint:[\s\S]*?required:\s*false[\s\S]*?default:\s*""/,
    );
    expect(workflow).toContain(
      "if: inputs.mode == 'dry-run' || (inputs.confirmation == 'APPLY_PUBLIC_PROJECTION' && inputs.expected_fingerprint != '')",
    );
    expect(workflow).toContain('if [ "$PROJECTION_MODE" = "apply" ]; then');
    expect(workflow).toContain('test -n "$EXPECTED_FINGERPRINT"');
    expect(workflow).toContain('--project greek-yogert');
    expect(workflow).toContain('test "$FIREBASE_PROJECT_ID" = "greek-yogert"');
    expect(workflow).toContain(
      'test "$FIREBASE_PROJECT_ID" != "greek-yogert-customer-uat-2026"',
    );
  });
});
