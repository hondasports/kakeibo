import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildBody,
  classifyChanges,
  extractPullNumbers,
  subjectsWithoutNumber,
  isUserVisibleChange,
  parseArguments,
  runPromotePreview,
} from "./promote-preview.mjs";

const BASE_SHA = "1111111111111111111111111111111111111111";
const HEAD_SHA = "2222222222222222222222222222222222222222";

/** git・gh の呼び出しを固定応答にする。args の先頭の語で引く。 */
function fakeTools({
  existing = [],
  subjects = [],
  changed = [],
  counts = "0\t3",
  titles = {},
  createOutput = "https://github.com/o/r/pull/900",
} = {}) {
  const calls = { git: [], gh: [] };
  const git = (args) => {
    calls.git.push(args);
    const joined = args.join(" ");
    if (joined.startsWith("fetch")) return "";
    if (joined.startsWith("rev-parse origin/main")) return BASE_SHA;
    if (joined.startsWith("rev-parse origin/preview")) return HEAD_SHA;
    if (joined.startsWith("rev-list --left-right --count")) return counts;
    if (joined.startsWith("diff --stat")) return " src/a.ts | 2 +-\n 1 file changed";
    if (joined.startsWith("diff --name-only")) return changed.join("\0");
    if (joined.startsWith("log --first-parent")) return subjects.join("\n");
    throw new Error(`unexpected git: ${joined}`);
  };
  const gh = (args) => {
    calls.gh.push(args);
    if (args[0] === "pr" && args[1] === "list") return JSON.stringify(existing);
    if (args[0] === "pr" && args[1] === "view") {
      const title = titles[args[2]];
      if (title === undefined) throw new Error("not found");
      return JSON.stringify({ title });
    }
    if (args[0] === "pr" && args[1] === "create") {
      calls.createBody = readFileSync(args[args.indexOf("--body-file") + 1], "utf8");
      return `${createOutput}\n`;
    }
    throw new Error(`unexpected gh: ${args.join(" ")}`);
  };
  return { git, gh, calls };
}

describe("extractPullNumbers", () => {
  it("takes the trailing (#123) of each subject and skips subjects without one", () => {
    expect(
      extractPullNumbers([
        "feat: a (#12)",
        "fix: quotes (#3) と (#45)",
        "Merge branch 'x'",
        "chore: no number",
      ]),
    ).toEqual(["12", "45"]);
  });
});

describe("subjectsWithoutNumber", () => {
  it("keeps the subjects that carry no (#123), so commits without a PR are not dropped", () => {
    expect(subjectsWithoutNumber(["feat: a (#12)", "fix: direct commit"])).toEqual([
      "fix: direct commit",
    ]);
  });
});

describe("isUserVisibleChange", () => {
  it("treats tests, e2e, docs, markdown and skills as not user visible", () => {
    for (const file of [
      "src/App.test.tsx",
      "scripts/a.test.mjs",
      "e2e/home.spec.ts",
      "tests/workflow/x.test.ts",
      "docs/guide.md",
      "README.md",
      "skills/x/SKILL.md",
    ]) {
      expect(isUserVisibleChange(file), file).toBe(false);
    }
    expect(isUserVisibleChange("src/App.tsx")).toBe(true);
    expect(isUserVisibleChange("convex/schema.ts")).toBe(true);
  });
});

describe("classifyChanges", () => {
  it("flags schema, convex, auth related files and config files", () => {
    const result = classifyChanges([
      "convex/schema.ts",
      "convex/groupMembers.ts",
      "convex/lib/adminGuard.ts",
      "convex/receipts.ts",
      "vercel.json",
      ".github/workflows/ci.yml",
      "package.json",
      "src/App.tsx",
    ]);

    expect(result.schema).toEqual(["convex/schema.ts"]);
    expect(result.convex).toHaveLength(4);
    expect(result.authorization).toEqual(["convex/groupMembers.ts", "convex/lib/adminGuard.ts"]);
    expect(result.config).toEqual(["vercel.json", ".github/workflows/ci.yml", "package.json"]);
  });
});

describe("buildBody", () => {
  it("has the four sections, the SHAs and no update history block", () => {
    const body = buildBody({
      baseSha: BASE_SHA,
      headSha: HEAD_SHA,
      counts: { behind: 0, ahead: 2 },
      pulls: [{ number: "12", title: "feat: a" }],
      classification: classifyChanges(["convex/schema.ts"]),
    });

    expect(body).toMatch(/## 概要[\s\S]*## 変更内容[\s\S]*## リスク・確認事項[\s\S]*## 検証/);
    expect(body).toContain(BASE_SHA);
    expect(body).toContain(HEAD_SHA);
    expect(body).toContain("#12 feat: a");
    expect(body).toContain("convex/schema.ts");
    expect(body).not.toContain("更新履歴");
  });
});

describe("parseArguments", () => {
  it("requires a release: title together with --create", () => {
    expect(
      parseArguments([
        "--create",
        "--title",
        "release: x を main に反映",
        "--body-file",
        "/tmp/b.md",
      ]),
    ).toMatchObject({
      create: true,
      title: "release: x を main に反映",
      bodyFile: "/tmp/b.md",
    });
    expect(() => parseArguments(["--create", "--body-file", "/tmp/b.md"])).toThrow("--title");
    expect(() =>
      parseArguments(["--create", "--title", "feat: x", "--body-file", "/tmp/b.md"]),
    ).toThrow("release: ");
    // 雛形のままの本文（（記入）が残る）で作らないよう、本文ファイルを必須にする
    expect(() => parseArguments(["--create", "--title", "release: x"])).toThrow("--body-file");
    expect(() => parseArguments(["--title", "release: x"])).toThrow("--create");
    expect(() => parseArguments(["--unknown"])).toThrow("未知の引数");
  });
});

describe("runPromotePreview", () => {
  it("reports the existing promotion PR and does not read the range or create anything", () => {
    const tools = fakeTools({
      existing: [{ number: 800, url: "https://github.com/o/r/pull/800" }],
    });

    const result = runPromotePreview({ ...tools, create: true, title: "release: x" });

    expect(result.exitCode).toBe(0);
    expect(result.status).toBe("EXISTING");
    expect(result.lines.join("\n")).toContain("#800");
    expect(result.lines.join("\n")).toContain("https://github.com/o/r/pull/800");
    expect(tools.calls.git).toEqual([]);
    expect(tools.calls.gh).toHaveLength(1);
    expect(tools.calls.gh[0]).toEqual([
      "pr",
      "list",
      "--base",
      "main",
      "--head",
      "preview",
      "--state",
      "open",
      "--json",
      "number,url",
    ]);
  });

  it("lists the PR numbers from the first-parent log with their titles", () => {
    const tools = fakeTools({
      subjects: ["feat: a (#12)", "fix: b (#13)"],
      changed: ["src/a.ts"],
      titles: { 12: "feat: a title" },
    });

    const result = runPromotePreview(tools);
    const output = result.lines.join("\n");

    expect(result.status).toBe("READY");
    expect(output).toContain("#12 feat: a title");
    expect(output).toContain("#13");
    expect(output).toContain("取得できなかった");
    expect(output).toContain("## 概要");
    expect(tools.calls.git[0]).toEqual(["fetch", "origin", "preview", "main"]);
    expect(tools.calls.gh.some((args) => args[1] === "create")).toBe(false);
  });

  it("warns when the incoming changes are only tests and docs", () => {
    const tools = fakeTools({
      subjects: ["test: a (#12)"],
      changed: ["scripts/a.test.mjs", "docs/x.md", "skills/y/SKILL.md"],
      titles: { 12: "test: a" },
    });

    const output = runPromotePreview(tools).lines.join("\n");

    expect(output).toContain("WARNING");
    expect(output).toContain("利用者に見える変化");
  });

  it("does not warn when a user visible file is included", () => {
    const tools = fakeTools({
      subjects: ["feat: a (#12)"],
      changed: ["src/App.tsx", "docs/x.md"],
      titles: { 12: "feat: a" },
    });

    expect(runPromotePreview(tools).lines.join("\n")).not.toContain("WARNING");
  });

  it("creates the PR only with --create, with base main, head preview and a body file", () => {
    const tools = fakeTools({
      subjects: ["feat: a (#12)"],
      changed: ["src/App.tsx"],
      titles: { 12: "feat: a" },
    });

    const bodyPath = path.join(mkdtempSync(path.join(os.tmpdir(), "promote-test-")), "body.md");
    writeFileSync(bodyPath, `## 概要\n${HEAD_SHA}\n`);

    const result = runPromotePreview({
      ...tools,
      create: true,
      title: "release: a を main に反映",
      bodyFile: bodyPath,
    });

    const create = tools.calls.gh.find((args) => args[1] === "create");
    expect(result.status).toBe("CREATED");
    expect(result.lines.join("\n")).toContain("https://github.com/o/r/pull/900");
    expect(create.slice(0, 2)).toEqual(["pr", "create"]);
    expect(create[create.indexOf("--base") + 1]).toBe("main");
    expect(create[create.indexOf("--head") + 1]).toBe("preview");
    expect(create[create.indexOf("--title") + 1]).toBe("release: a を main に反映");
    expect(create).not.toContain("--merge");
    expect(tools.calls.createBody).toContain(HEAD_SHA);
  });

  it("uses the body file given by --body-file instead of the generated one", () => {
    const tools = fakeTools({ subjects: ["feat: a (#12)"], changed: ["src/App.tsx"] });
    const bodyPath = path.join(mkdtempSync(path.join(os.tmpdir(), "promote-test-")), "body.md");
    writeFileSync(bodyPath, "custom body\n");

    runPromotePreview({ ...tools, create: true, title: "release: a", bodyFile: bodyPath });

    const create = tools.calls.gh.find((args) => args[1] === "create");
    expect(create[create.indexOf("--body-file") + 1]).toBe(bodyPath);
  });

  it("refuses to create a PR whose body still has the template's blanks", () => {
    const tools = fakeTools({ subjects: ["feat: a (#12)"], changed: ["src/App.tsx"] });
    const bodyPath = path.join(mkdtempSync(path.join(os.tmpdir(), "promote-test-")), "body.md");
    writeFileSync(bodyPath, "- 未検証の項目: （記入）\n");

    expect(() =>
      runPromotePreview({ ...tools, create: true, title: "release: a", bodyFile: bodyPath }),
    ).toThrow("（記入）");
    expect(tools.calls.gh.some((args) => args[1] === "create")).toBe(false);
  });

  it("does not create a PR when there is nothing to promote", () => {
    const tools = fakeTools({ counts: "0\t0" });

    const result = runPromotePreview({ ...tools, create: true, title: "release: x" });

    expect(result.status).toBe("NOTHING_TO_PROMOTE");
    expect(result.exitCode).toBe(1);
    expect(tools.calls.gh.some((args) => args[1] === "create")).toBe(false);
  });
});
