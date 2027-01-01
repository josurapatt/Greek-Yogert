import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MODEL_CHAIN,
  appendTraceStep,
  buildWorkerPrompt,
  computeFileDigest,
  getChangedFilesBetweenSnapshots,
  parseArgs,
  parseOpenCodeNdjson,
  resolveModelChain,
} from "../.agents/run-worker.mjs";
import {
  checkBundleIsolation,
  checkFileScope,
  checkForbiddenFiles,
  checkProtectedFiles,
  detectTestWeakening,
  findCrlfFiles,
  parseGateArgs,
  resolveDiffBase,
} from "../.agents/check-gate.mjs";
import {
  classifyModelTier,
  computeTraceSummary,
  getModelStyle,
  getTokenTotals,
  renderHtml,
} from "../.agents/render-trace.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeBundleAssets(
  assets: Record<string, string>,
  prefix = "gate-bundle-",
) {
  const dir = makeTempDir(prefix);
  const assetsDir = join(dir, "assets");
  mkdirSync(assetsDir, { recursive: true });
  for (const [name, content] of Object.entries(assets)) {
    writeFileSync(join(assetsDir, name), content, "utf8");
  }
  return dir;
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("run-worker.mjs", () => {
  it("parses CLI flags and positional prompts", () => {
    const parsed = parseArgs([
      "--mode",
      "research",
      "--allow",
      "AGENTS.md,.agents/",
      "--allow-protected=src/types.ts",
      "--models",
      "opencode/deepseek-v4.1-flash-free,opencode/hy4-flash-free",
      "--timeout",
      "90",
      "--retry-abort",
      "3",
      "--stage",
      "Scan",
      "--task",
      "Audit",
      "--no-trace",
      "Summarize",
      "files",
    ]);

    expect(parsed).toEqual({
      mode: "research",
      allow: ["AGENTS.md", ".agents/"],
      allowProtected: ["src/types.ts"],
      models: [
        "opencode/deepseek-v4.1-flash-free",
        "opencode/hy4-flash-free",
      ],
      session: "",
      promptFile: "",
      timeout: 90,
      retryAbort: 3,
      stage: "Scan",
      task: "Audit",
      traceFile: ".agents/run-trace.json",
      noTrace: true,
      prompt: "Summarize files",
    });

    expect(() => parseArgs(["--mode", "invalid"])).toThrow(/Invalid --mode/);
    expect(() => parseArgs(["--timeout", "0"])).toThrow(/Invalid --timeout/);
    expect(() => parseArgs(["--retry-abort", "0"])).toThrow(
      /Invalid --retry-abort/,
    );
  });

  it("filters OpenRouter models when OPENROUTER_API_KEY is absent", () => {
    expect(resolveModelChain({ env: { OPENROUTER_API_KEY: "key" } })).toEqual(
      DEFAULT_MODEL_CHAIN,
    );
    expect(resolveModelChain({ env: {} })).toEqual([
      "opencode/deepseek-v4.1-flash-free",
      "opencode/hy4-flash-free",
    ]);
    expect(
      resolveModelChain({
        modelsOverride: ["openrouter/z-ai/glm-5.3:free"],
        env: {},
      }),
    ).toEqual([
      "opencode/deepseek-v4.1-flash-free",
      "opencode/hy4-flash-free",
    ]);
  });

  it("builds read-only research and bounded code prompts", () => {
    const research = buildWorkerPrompt({
      mode: "research",
      prompt: "Map the routing table",
    });
    expect(research).toContain("READ-ONLY RESEARCH");
    expect(research).toContain("do NOT edit");
    expect(research).toContain("Map the routing table");

    const code = buildWorkerPrompt({
      mode: "code",
      prompt: "Fix helper",
      allowFiles: ["src/utils/helper.ts"],
      allowProtected: ["src/types.ts"],
    });
    expect(code).toContain("src/utils/helper.ts");
    expect(code).toContain("firestore.production.rules");
    expect(code).not.toContain("src/types.ts");
    expect(code).toContain("self-healing verification loop");
  });

  it("parses OpenCode NDJSON tokens, final message, retries, and truncates long summaries", () => {
    const longLines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join(
      "\n",
    );
    const ndjson = [
      "non-json banner line",
      JSON.stringify({
        type: "step_start",
        sessionID: "ses_123",
        part: { sessionID: "ses_123", messageID: "msg_1", type: "step-start" },
      }),
      JSON.stringify({
        type: "text",
        sessionID: "ses_123",
        part: { messageID: "msg_1", type: "text", text: "intermediate text" },
      }),
      JSON.stringify({
        type: "tool_use",
        sessionID: "ses_123",
        part: { type: "tool" },
      }),
      JSON.stringify({
        type: "step_finish",
        sessionID: "ses_123",
        part: {
          messageID: "msg_1",
          type: "step-finish",
          cost: 0,
          tokens: {
            input: 1200,
            output: 40,
            reasoning: 10,
            cache: { read: 800, write: 0 },
          },
        },
      }),
      JSON.stringify({
        type: "text",
        sessionID: "ses_123",
        part: { messageID: "msg_2", type: "text", text: longLines },
      }),
      JSON.stringify({
        type: "step_finish",
        sessionID: "ses_123",
        part: {
          messageID: "msg_2",
          type: "step-finish",
          cost: 0,
          tokens: {
            input: 500,
            output: 60,
            reasoning: 5,
            cache: { read: 200, write: 0 },
          },
        },
      }),
    ].join("\n");

    const parsed = parseOpenCodeNdjson(ndjson, {
      maxSummaryLines: 5,
      maxSummaryChars: 100,
    });
    expect(parsed.sessionId).toBe("ses_123");
    expect(parsed.inputTokens).toBe(1700);
    expect(parsed.outputTokens).toBe(100);
    expect(parsed.reasoningTokens).toBe(15);
    expect(parsed.cacheReadTokens).toBe(1000);
    expect(parsed.costUsd).toBe(0);
    expect(parsed.hasToolActivity).toBe(true);
    expect(parsed.hasTextOutput).toBe(true);
    expect(parsed.summary).toContain("line 1");
    expect(parsed.summary).toContain("(truncated)");
    expect(parsed.summary).not.toContain("intermediate text");

    const retryNdjson = JSON.stringify({
      type: "retry",
      sessionID: "ses_429",
      attempt: 2,
      error: {
        type: "provider.rate-limit",
        status: 429,
        message: "temporarily rate-limited upstream",
      },
    });
    const retryParsed = parseOpenCodeNdjson(retryNdjson);
    expect(retryParsed.retryCount).toBe(1);
    expect(retryParsed.retryableError).toBe(true);
    expect(retryParsed.lastError).toContain("rate-limited");
  });

  it("detects further edits on already-dirty and untracked files by content digest", () => {
    const dir = makeTempDir("worker-snapshot-");
    const dirtyPath = join(dir, "dirty.ts");
    const untrackedPath = join(dir, "untracked.ts");
    writeFileSync(dirtyPath, "one\n", "utf8");
    writeFileSync(untrackedPath, "alpha\n", "utf8");

    const before = new Map([
      ["dirty.ts", { status: " M", digest: computeFileDigest(dirtyPath) }],
      [
        "untracked.ts",
        { status: "??", digest: computeFileDigest(untrackedPath) },
      ],
      ["stable.ts", { status: " M", digest: "same-digest" }],
    ]);

    writeFileSync(dirtyPath, "two\n", "utf8");
    writeFileSync(untrackedPath, "beta\n", "utf8");

    const after = new Map([
      ["dirty.ts", { status: " M", digest: computeFileDigest(dirtyPath) }],
      [
        "untracked.ts",
        { status: "??", digest: computeFileDigest(untrackedPath) },
      ],
      ["stable.ts", { status: " M", digest: "same-digest" }],
    ]);

    expect(getChangedFilesBetweenSnapshots(before, after)).toEqual([
      "dirty.ts",
      "untracked.ts",
    ]);
    expect(computeFileDigest(join(dir, "missing.ts"))).toBe("__DELETED__");
  });

  it("appends trace entries cleanly to run-trace.json", () => {
    const dir = makeTempDir("worker-trace-");
    const tracePath = join(dir, ".agents", "run-trace.json");

    appendTraceStep(
      tracePath,
      {
        model: "opencode/deepseek-v4.1-flash-free",
        stage: "Research",
        status: "PASS",
        durationSec: 2.345,
        inputTokens: 1000,
        outputTokens: 120,
        reasoningTokens: 20,
        cacheReadTokens: 400,
        costUsd: 0,
        tier: "free",
        sessionId: "ses_1",
        summary: "Mapped files",
      },
      { branch: "chore/test", task: "Workflow Test" },
    );

    appendTraceStep(tracePath, {
      model: "opencode/hy4-flash-free",
      stage: "Implement",
      status: "PASS",
      durationSec: 4.5,
      inputTokens: 2000,
      outputTokens: 300,
      costUsd: 0,
      summary: "Edited files",
    });

    const saved = JSON.parse(readFileSync(tracePath, "utf8"));
    expect(saved.branch).toBe("chore/test");
    expect(saved.task).toBe("Workflow Test");
    expect(saved.steps).toHaveLength(2);
    expect(saved.steps[0].order).toBe(1);
    expect(saved.steps[0].durationSec).toBe(2.35);
    expect(saved.steps[1].order).toBe(2);
    expect(saved.steps[1].tier).toBe("free");
  });
});

describe("check-gate.mjs", () => {
  it("parses gate CLI flags", () => {
    expect(
      parseGateArgs([
        "--base",
        "origin/main",
        "--allow",
        "AGENTS.md,.agents/",
        "--tests",
        "scripts/agentWorkflow.test.ts",
        "--skip-build",
      ]),
    ).toEqual({
      base: "origin/main",
      allow: ["AGENTS.md", ".agents/"],
      allowProtected: [],
      tests: ["scripts/agentWorkflow.test.ts"],
      skipTsc: false,
      skipLint: false,
      skipTests: false,
      skipBuild: true,
      allowTestDeletion: false,
    });
  });

  it("blocks secret/cache files while allowing example env templates", () => {
    const res = checkForbiddenFiles([
      ".env",
      ".env.local",
      "keys/prod-service-account-key.json",
      ".firebaserc",
      "node_modules/pkg/index.js",
      "dist/assets/index.js",
      ".env.example",
      ".env.customer-uat.example",
      "src/App.tsx",
    ]);
    expect(res.ok).toBe(false);
    expect(res.violations).toEqual([
      ".env",
      ".env.local",
      "keys/prod-service-account-key.json",
      ".firebaserc",
      "node_modules/pkg/index.js",
      "dist/assets/index.js",
    ]);
  });

  it("guards protected files and enforces allowlist scope", () => {
    expect(
      checkProtectedFiles(["firestore.production.rules", "AGENTS.md"]).ok,
    ).toBe(false);
    expect(
      checkProtectedFiles(
        ["firestore.production.rules", "AGENTS.md"],
        ["firestore.production.rules"],
      ).ok,
    ).toBe(true);

    const scope = checkFileScope(
      [
        "AGENTS.md",
        ".agents/run-worker.mjs",
        ".agents/logs/run.ndjson",
        "src/pages/OrderPage.tsx",
      ],
      ["AGENTS.md", ".agents/"],
    );
    expect(scope.ok).toBe(false);
    expect(scope.outOfScope).toEqual(["src/pages/OrderPage.tsx"]);
  });

  it("detects CRLF line endings and skips binary assets", () => {
    const dir = makeTempDir("gate-crlf-");
    writeFileSync(join(dir, "lf.txt"), "hello\nworld\n", "utf8");
    writeFileSync(join(dir, "crlf.txt"), "hello\r\nworld\r\n", "utf8");
    writeFileSync(join(dir, "image.png"), "fake\r\nbinary", "utf8");

    expect(findCrlfFiles(["lf.txt", "crlf.txt", "image.png"], dir)).toEqual([
      "crlf.txt",
    ]);
  });

  it("detects weakened or deleted tests without flagging non-test files", () => {
    const skipLine = "+" + "  it." + "skip('breaks', () => {});";
    const onlyLine = "+" + "  describe." + "only('focus', () => {});";
    const xitLine = "+" + "  x" + "it('disabled', () => {});";

    const diffText = [
      "+++ b/src/helper.ts",
      skipLine,
      "+++ b/src/helper.test.ts",
      skipLine,
      onlyLine,
      xitLine,
    ].join("\n");

    const res = detectTestWeakening({
      diffText,
      deletedFiles: ["src/old.spec.ts", "src/unused.ts"],
    });
    expect(res.ok).toBe(false);
    expect(res.deletedTestFiles).toEqual(["src/old.spec.ts"]);
    expect(res.weakenedMatches).toHaveLength(3);
    expect(res.weakenedMatches[0].file).toBe("src/helper.test.ts");

    expect(
      detectTestWeakening({
        diffText: "",
        deletedFiles: ["src/old.spec.ts"],
        allowTestDeletion: true,
      }).ok,
    ).toBe(true);
  });

  it("resolves diff base to the merge-base so upstream commits do not pollute the diff", () => {
    const dir = makeTempDir("gate-merge-base-");
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: dir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();

    git("init", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test User");
    git("config", "commit.gpgsign", "false");

    writeFileSync(join(dir, "baseline.txt"), "base\n", "utf8");
    git("add", ".");
    git("commit", "-m", "initial");
    const forkPoint = git("rev-parse", "HEAD");

    git("checkout", "-b", "feature");
    writeFileSync(join(dir, "feature.txt"), "feature\n", "utf8");
    git("add", ".");
    git("commit", "-m", "feature work");

    git("checkout", "main");
    writeFileSync(join(dir, "upstream.txt"), "upstream\n", "utf8");
    git("add", ".");
    git("commit", "-m", "upstream advance");

    git("checkout", "feature");

    const diffBase = resolveDiffBase("main", dir);
    expect(diffBase).toBe(forkPoint);

    const changedFiles = git("diff", "--name-only", diffBase)
      .split(/\r?\n/)
      .filter(Boolean);
    expect(changedFiles).toContain("feature.txt");
    expect(changedFiles).not.toContain("upstream.txt");
  });

  it("validates Customer QR and index bundle isolation", () => {
    const cleanDir = makeTempDir("gate-bundle-clean-");
    mkdirSync(join(cleanDir, "assets"));
    writeFileSync(join(cleanDir, "assets", "CustomerOrderingApp-abc.js"), "ok");
    writeFileSync(join(cleanDir, "assets", "index-def.js"), "ok");
    expect(checkBundleIsolation(cleanDir).ok).toBe(true);

    const dirtyDir = makeTempDir("gate-bundle-dirty-");
    mkdirSync(join(dirtyDir, "assets"));
    writeFileSync(
      join(dirtyDir, "assets", "CustomerOrderingApp-abc.js"),
      "expense_entries",
    );
    writeFileSync(join(dirtyDir, "assets", "index-def.js"), "ok");
    const dirty = checkBundleIsolation(dirtyDir);
    expect(dirty.ok).toBe(false);
    expect(dirty.violations[0].markers).toEqual(["expense_entries"]);
  });

  it("follows transitive static imports from CustomerOrderingApp and lists all checked chunks", () => {
    const dir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{a}from"./shared-123.js";',
      "shared-123.js": "import{b}from'./leaf-456.js';",
      "leaf-456.js": "export const b=1;",
      "index-def.js": "console.log('ok');",
    });

    const res = checkBundleIsolation(dir);
    expect(res.ok).toBe(true);
    expect(res.checkedFiles).toEqual([
      "CustomerOrderingApp-abc.js",
      "index-def.js",
      "leaf-456.js",
      "shared-123.js",
    ]);
  });

  it("reports leaks in statically and dynamically imported transitive chunks with all markers", () => {
    const staticDir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{a}from"./shared-123.js";',
      "shared-123.js": "import{b}from'./leaf-456.js';",
      "leaf-456.js":
        'const marks=["subscribeProductImages","ProductsPage","expense_items","confirmCustomerRequestTransaction","StaffApp"];',
      "index-def.js": "console.log('ok');",
    });

    const staticRes = checkBundleIsolation(staticDir);
    expect(staticRes.ok).toBe(false);
    expect(staticRes.violations).toEqual([
      {
        file: "leaf-456.js",
        markers: [
          "subscribeProductImages",
          "ProductsPage",
          "expense_items",
          "confirmCustomerRequestTransaction",
          "StaffApp",
        ],
      },
    ]);

    const dynamicDir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{a}from"./shared-123.js";',
      "shared-123.js": "const load=()=>import(`./lazy-789.js`);",
      "lazy-789.js":
        'const marks=["rejectCustomerRequestTransaction","HistoryPage"];',
      "index-def.js": "console.log('ok');",
    });

    const dynamicRes = checkBundleIsolation(dynamicDir);
    expect(dynamicRes.ok).toBe(false);
    expect(dynamicRes.violations).toEqual([
      {
        file: "lazy-789.js",
        markers: ["rejectCustomerRequestTransaction", "HistoryPage"],
      },
    ]);
  });

  it("flags forbidden staff-only chunk filenames imported by CustomerOrderingApp", () => {
    const dir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{p}from"./posPreferences-abc.js";',
      "posPreferences-abc.js": "export const p=1;",
      "index-def.js": "console.log('ok');",
    });

    const res = checkBundleIsolation(dir);
    expect(res.ok).toBe(false);
    expect(res.violations).toEqual([
      {
        file: "CustomerOrderingApp-abc.js",
        markers: ["posPreferences"],
      },
      {
        file: "posPreferences-abc.js",
        markers: ["chunk:posPreferences-abc.js"],
      },
    ]);
  });

  it("ignores Vite preload strings and dynamic imports when scanning index-*.js", () => {
    const dir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{a}from"./shared-123.js";',
      "shared-123.js": "export const a=1;",
      "index-def.js":
        'const deps=["assets/StaffApp-xyz.js"];const lazy=()=>import("./StaffApp-xyz.js");',
      "StaffApp-xyz.js":
        'const marks=["expense_items","ProductsPage","StaffApp"];',
    });

    const res = checkBundleIsolation(dir);
    expect(res.ok).toBe(true);
    expect(res.checkedFiles).toEqual([
      "CustomerOrderingApp-abc.js",
      "index-def.js",
      "shared-123.js",
    ]);
  });

  it("handles circular chunk imports without looping", () => {
    const dir = writeBundleAssets({
      "CustomerOrderingApp-abc.js": 'import{a}from"./cycle-a.js";',
      "cycle-a.js": 'import{b}from"./cycle-b.js";',
      "cycle-b.js":
        'import{a}from"./cycle-a.js";import{c}from"./CustomerOrderingApp-abc.js";',
      "index-def.js": "console.log('ok');",
    });

    const res = checkBundleIsolation(dir);
    expect(res.ok).toBe(true);
    expect(res.checkedFiles).toEqual([
      "CustomerOrderingApp-abc.js",
      "cycle-a.js",
      "cycle-b.js",
      "index-def.js",
    ]);
  });
});

describe("render-trace.mjs", () => {
  it("styles free fallback flash models emerald rather than amber", () => {
    const emerald = { bg: "#064e3b", text: "#6ee7b7", border: "#10b981" };
    expect(getModelStyle("opencode/deepseek-v4.1-flash-free")).toEqual(emerald);
    expect(getModelStyle("opencode/hy4-flash-free")).toEqual(emerald);
    expect(getModelStyle("openrouter/z-ai/glm-5.3:free")).toEqual(emerald);
    expect(getModelStyle("check-gate.mjs")).toEqual({
      bg: "#164e63",
      text: "#67e8f9",
      border: "#06b6d4",
    });
    expect(getModelStyle("Gemini Helium (Reviewer)")).toEqual({
      bg: "#78350f",
      text: "#fcd34d",
      border: "#f59e0b",
    });
    expect(getModelStyle("Gemini Neon")).toEqual({
      bg: "#1e3a8a",
      text: "#93c5fd",
      border: "#3b82f6",
    });
  });

  it("computes Free vs Gemini offload percentage and supports legacy traces", () => {
    expect(classifyModelTier({ model: "opencode/hy4-flash-free" })).toBe(
      "free",
    );
    expect(classifyModelTier({ model: "check-gate.mjs", costUsd: 0 })).toBe(
      "zero",
    );
    expect(classifyModelTier({ model: "Gemini Helium" })).toBe("gemini");
    expect(classifyModelTier({ model: "Gemini Helium", costUsd: 0 })).toBe(
      "gemini",
    );
    expect(classifyModelTier({ model: "local-ollama", costUsd: 0 })).toBe(
      "free",
    );

    expect(
      getTokenTotals({
        inputTokens: 100,
        outputTokens: 20,
        reasoningTokens: 5,
        cacheReadTokens: 80,
      }),
    ).toEqual({
      input: 100,
      output: 20,
      reasoning: 5,
      cacheRead: 80,
      total: 120,
    });

    const summary = computeTraceSummary([
      {
        model: "opencode/deepseek-v4.1-flash-free",
        status: "PASS",
        durationSec: 3,
        inputTokens: 700,
        outputTokens: 100,
        costUsd: 0,
      },
      {
        model: "Gemini Helium",
        status: "PASS",
        durationSec: 2,
        inputTokens: 180,
        outputTokens: 20,
      },
    ]);
    expect(summary.freeTokens).toBe(800);
    expect(summary.geminiTokens).toBe(200);
    expect(summary.offloadedPct).toBeCloseTo(80, 1);

    const html = renderHtml({
      branch: "chore/optimize-3-model-workflow-v2",
      task: "Workflow v2",
      steps: [
        {
          order: 1,
          model: "opencode/deepseek-v4.1-flash-free",
          stage: "Research",
          status: "PASS",
          durationSec: 2,
          inputTokens: 700,
          outputTokens: 100,
          reasoningTokens: 12,
          cacheReadTokens: 500,
          costUsd: 0,
          summary: "Done",
        },
        {
          order: 2,
          model: "Gemini Helium",
          stage: "Review",
          status: "PASS",
          durationSec: 1.5,
          inputTokens: 180,
          outputTokens: 20,
          summary: "PASS",
        },
      ],
    });
    expect(html).toContain("Offloaded to Free: 80.0%");
    expect(html).toContain("12 rsn");
    expect(html).toContain("500 cache");

    const legacyHtml = renderHtml({
      branch: "legacy",
      task: "Legacy trace",
      steps: [
        {
          order: 1,
          model: "Gemini Neon",
          stage: "Plan",
          status: "PASS",
          durationSec: 4,
          summary: "No token fields",
        },
      ],
    });
    expect(legacyHtml).toContain("Legacy trace");
    expect(legacyHtml).not.toContain("Offloaded to Free:");
  });
});
