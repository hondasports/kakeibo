import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildBody,
  classifyChanges,
  isUserVisibleChange,
  parseArguments,
  pullNumberFromSubject,
  runPromotePreview,
} from "./promote-preview.mjs";

const BASE_SHA = "1111111111111111111111111111111111111111";
const HEAD_SHA = "2222222222222222222222222222222222222222";

const REPO = "repos/o/r";

/** GraphQLを使えない環境（クラウドセッション）で gh が返すエラー。 */
function graphqlForbidden(args) {
  return new Error(
    `Command failed: gh ${args.join(" ")}\nHTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API (gh api repos/{owner}/{repo}/...).`,
  );
}

/** `gh api` の `-f`・`-F key=@file` を、ghと同じ規則で送信内容に直す。 */
function readFields(args) {
  const fields = {};
  args.forEach((arg, index) => {
    if (arg !== "-f" && arg !== "-F") return;
    const [, key, value] = /^([^=]+)=([\s\S]*)$/.exec(args[index + 1]);
    fields[key] =
      arg === "-F" && value.startsWith("@") ? readFileSync(value.slice(1), "utf8") : value;
  });
  return fields;
}

/** previewへマージ済みのPR（`commits/{sha}/pulls` の要素）。 */
function mergedPull(number, title, overrides = {}) {
  return {
    number,
    title,
    merged_at: "2026-12-20T00:36:28Z",
    base: { ref: "preview" },
    ...overrides,
  };
}

/**
 * git・gh の呼び出しを固定応答にする。gh は `gh api <REST path>` だけに応え、それ以外
 * （`gh pr ...`・`gh repo view`・`gh api graphql`）はGraphQLを使えない環境と同じ403にする。
 * `commits` は新しい順の { sha, subject, pulls }。`pulls` は `commits/{sha}/pulls` の応答で、
 * 省くと取得の失敗。`titles` は `pulls/{n}` で引けるPRのタイトルで、無い番号は404。
 */
function fakeTools({
  origin = "https://github.com/o/r.git",
  existing = [],
  commits = [],
  changed = [],
  counts = "0\t3",
  titles = {},
} = {}) {
  const calls = { git: [], gh: [], created: [] };
  const git = (args) => {
    calls.git.push(args);
    const joined = args.join(" ");
    if (joined === "remote get-url origin") return `${origin}\n`;
    if (joined.startsWith("fetch")) return "";
    if (joined.startsWith("rev-parse origin/main")) return BASE_SHA;
    if (joined.startsWith("rev-parse origin/preview")) return HEAD_SHA;
    if (joined.startsWith("rev-list --left-right --count")) return counts;
    if (joined.startsWith("diff --stat")) return " src/a.ts | 2 +-\n 1 file changed";
    if (joined.startsWith("diff --name-only")) return changed.join("\0");
    if (joined.startsWith("log --first-parent --format=%H %s"))
      return commits.map(({ sha, subject }) => `${sha} ${subject}`).join("\n");
    throw new Error(`unexpected git: ${joined}`);
  };
  const gh = (args) => {
    calls.gh.push(args);
    if (args[0] !== "api" || args[1] === "graphql") throw graphqlForbidden(args);
    if (args.includes("POST")) {
      if (!args.includes(`${REPO}/pulls`)) throw new Error(`unexpected POST: ${args.join(" ")}`);
      calls.created.push(readFields(args));
      return JSON.stringify({ number: 900, html_url: "https://github.com/o/r/pull/900" });
    }
    const [pathname, query] = args[1].split("?");
    if (pathname === `${REPO}/pulls`) {
      const params = Object.fromEntries(new URLSearchParams(query));
      expect(params).toEqual({ state: "open", base: "main", head: "o:preview" });
      return JSON.stringify(existing);
    }
    const commit = commits.find(({ sha }) => pathname === `${REPO}/commits/${sha}/pulls`);
    if (commit?.pulls) return JSON.stringify(commit.pulls);
    const number = pathname.match(/^repos\/o\/r\/pulls\/(\d+)$/)?.[1];
    if (titles[number] !== undefined)
      return JSON.stringify({ number: Number(number), title: titles[number] });
    throw new Error(`Command failed: gh ${args.join(" ")}\ngh: Not Found (HTTP 404)`);
  };
  return { git, gh, calls };
}

const COMMIT_A = {
  sha: "a".repeat(40),
  subject: "feat: a (#12)",
  pulls: [mergedPull(12, "feat: a title")],
};

function bodyFileWith(content) {
  const bodyPath = path.join(mkdtempSync(path.join(os.tmpdir(), "promote-test-")), "body.md");
  writeFileSync(bodyPath, content);
  return bodyPath;
}

describe("pullNumberFromSubject", () => {
  it("takes the last (#123) of the subject, or null without one", () => {
    expect(pullNumberFromSubject("feat: a (#12)")).toBe("12");
    expect(pullNumberFromSubject("fix: quotes (#3) と (#45)")).toBe("45");
    expect(pullNumberFromSubject("Merge branch 'x'")).toBeNull();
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
      existing: [{ number: 800, html_url: "https://github.com/o/r/pull/800" }],
    });

    const result = runPromotePreview({ ...tools, create: true, title: "release: x" });

    expect(result.exitCode).toBe(0);
    expect(result.status).toBe("EXISTING");
    expect(result.lines.join("\n")).toContain("#800");
    expect(result.lines.join("\n")).toContain("https://github.com/o/r/pull/800");
    expect(tools.calls.git).toEqual([["remote", "get-url", "origin"]]);
    expect(tools.calls.gh).toHaveLength(1);
    expect(tools.calls.created).toEqual([]);
  });

  it("fails instead of guessing when origin does not name a repository", () => {
    const tools = fakeTools({ origin: "origin" });

    expect(() => runPromotePreview(tools)).toThrow("origin");
    expect(tools.calls.gh).toEqual([]);
  });

  it("lists the PRs of the first-parent commits with their titles", () => {
    const tools = fakeTools({
      commits: [
        COMMIT_A,
        // commitからPRを引けないときは、件名の番号でPRを引く
        { sha: "b".repeat(40), subject: "fix: b (#13)" },
        // どちらでも引けない
        { sha: "c".repeat(40), subject: "fix: c (#14)", pulls: [] },
        { sha: "d".repeat(40), subject: "fix: direct commit", pulls: [] },
      ],
      changed: ["src/a.ts"],
      titles: { 13: "fix: b title" },
    });

    const result = runPromotePreview(tools);
    const output = result.lines.join("\n");

    expect(result.status).toBe("READY");
    expect(output).toContain("関連PR: #12, #13, #14");
    expect(output).toContain("- #12 feat: a title");
    expect(output).toContain("- #13 fix: b title");
    expect(output).toMatch(/- #14 （.*取得できなかった/);
    expect(output).toContain("PR番号を持たないcommit（1件）:\n  fix: direct commit");
    expect(output).toContain("- fix: direct commit");
    expect(output).toContain("## 概要");
    expect(tools.calls.git).toContainEqual(["fetch", "origin", "preview", "main"]);
    expect(tools.calls.created).toEqual([]);
  });

  it("uses the PR that merged the commit when the subject ends with an issue number", () => {
    const tools = fakeTools({
      commits: [
        {
          sha: "e".repeat(40),
          subject: "chore: rule (#1910)",
          pulls: [
            // 同じcommitを含むだけのPR（未マージ、またはmain向け）は取り込んだPRではない
            mergedPull(1981, "feat: open", { merged_at: null }),
            mergedPull(1800, "release: y", { base: { ref: "main" } }),
            mergedPull(1911, "chore: rule (#1910)"),
          ],
        },
      ],
      changed: ["src/a.ts"],
    });

    const output = runPromotePreview(tools).lines.join("\n");

    expect(output).toContain("関連PR: #1911\n");
    expect(output).toContain("- #1911 chore: rule (#1910)");
    expect(output).not.toMatch(/#1981|#1800|- #1910|取得できなかった/);
  });

  it("prefers the PR whose merge commit is the commit, and lists each PR once", () => {
    const first = "1".repeat(40);
    const second = "2".repeat(40);
    const own = mergedPull(21, "feat: own", { merge_commit_sha: first });
    const tools = fakeTools({
      commits: [
        {
          sha: first,
          subject: "feat: own (#21)",
          pulls: [mergedPull(20, "feat: other", { merge_commit_sha: "9".repeat(40) }), own],
        },
        { sha: second, subject: "feat: own part 1", pulls: [own] },
      ],
      changed: ["src/a.ts"],
    });

    const output = runPromotePreview(tools).lines.join("\n");

    expect(output).toContain("関連PR: #21\n");
    expect(output).not.toContain("PR番号を持たないcommit");
  });

  it("warns when the incoming changes are only tests and docs", () => {
    const tools = fakeTools({
      commits: [COMMIT_A],
      changed: ["scripts/a.test.mjs", "docs/x.md", "skills/y/SKILL.md"],
    });

    const output = runPromotePreview(tools).lines.join("\n");

    expect(output).toContain("WARNING");
    expect(output).toContain("利用者に見える変化");
  });

  it("does not warn when a user visible file is included", () => {
    const tools = fakeTools({ commits: [COMMIT_A], changed: ["src/App.tsx", "docs/x.md"] });

    expect(runPromotePreview(tools).lines.join("\n")).not.toContain("WARNING");
  });

  it("creates one PR with --create, with base main, head preview and the given body file", () => {
    const tools = fakeTools({ commits: [COMMIT_A], changed: ["src/App.tsx"] });
    const body = `## 概要\n${HEAD_SHA}\n`;

    const result = runPromotePreview({
      ...tools,
      create: true,
      title: "release: a を main に反映",
      bodyFile: bodyFileWith(body),
    });

    expect(result.status).toBe("CREATED");
    expect(result.lines.join("\n")).toContain("https://github.com/o/r/pull/900");
    expect(tools.calls.created).toEqual([
      { title: "release: a を main に反映", head: "preview", base: "main", body },
    ]);
    // マージはしない
    expect(tools.calls.gh.filter((args) => args.includes("--method"))).toHaveLength(1);
  });

  it("refuses to create a PR whose body still has the template's blanks", () => {
    const tools = fakeTools({ commits: [COMMIT_A], changed: ["src/App.tsx"] });
    const bodyFile = bodyFileWith("- 未検証の項目: （記入）\n");

    expect(() =>
      runPromotePreview({ ...tools, create: true, title: "release: a", bodyFile }),
    ).toThrow("（記入）");
    expect(tools.calls.created).toEqual([]);
  });

  it("does not create a PR when there is nothing to promote", () => {
    const tools = fakeTools({ counts: "0\t0" });

    const result = runPromotePreview({ ...tools, create: true, title: "release: x" });

    expect(result.status).toBe("NOTHING_TO_PROMOTE");
    expect(result.exitCode).toBe(1);
    expect(tools.calls.created).toEqual([]);
  });
});
