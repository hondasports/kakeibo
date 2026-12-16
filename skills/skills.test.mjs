import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const SKILLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(SKILLS_DIR);

// skills/skills.test.mjs のような skills/ 直下のファイルは、skill への参照として数えない。
const SKILL_REFERENCE = /(?<![\w./-])skills\/([a-z0-9-]+)(?![\w.-])/g;

const skillNames = () =>
  readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

const frontmatter = (name) => {
  const text = readFileSync(path.join(SKILLS_DIR, name, "SKILL.md"), "utf8");
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";
  const field = (key) => new RegExp(`^${key}:\\s*(.*)$`, "m").exec(block)?.[1]?.trim() ?? "";
  return { name: field("name"), description: field("description") };
};

const capabilitySkillsSection = () => {
  const agents = readFileSync(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
  const start = agents.indexOf("## Capability skills");
  const end = agents.indexOf("\n## ", start + 1);
  return agents.slice(start, end === -1 ? undefined : end);
};

const referencedSkills = (text) => [...text.matchAll(SKILL_REFERENCE)].map((match) => match[1]);

// Agentの実行環境（CLI・端末操作ツール）の名前・コマンド・画面の文言は docs/agent-runtimes.md にだけ書く。
// レビュー用の外部サービス名（CodeRabbit・Codexのレビュー・Devin Review）は実行環境ではないので並べない。
const RUNTIME_TERMS = [
  "Claude Code",
  "Codex CLI",
  "Devin CLI",
  "cmux",
  "agy",
  "run_in_background",
  "`/clear`",
  "`/new`",
  "print mode",
  "❭ Allow",
  "codex exec",
  "codex resume",
  "devin --",
  "devin list",
];

const runtimeTermPattern = (term) => {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = /^\w/.test(term) ? "(?<![\\w-])" : "";
  const after = /\w$/.test(term) ? "(?![\\w-])" : "";
  return new RegExp(`${before}${escaped}${after}`);
};

const runtimeTermsIn = (text) => {
  const patterns = RUNTIME_TERMS.map((term) => [term, runtimeTermPattern(term)]);
  return text
    .split("\n")
    .flatMap((line, index) =>
      patterns
        .filter(([, pattern]) => pattern.test(line))
        .map(([term]) => ({ line: index + 1, term })),
    );
};

describe("repository skills", () => {
  test("every skill has a SKILL.md whose frontmatter name matches its directory and has a description", () => {
    for (const name of skillNames()) {
      expect(existsSync(path.join(SKILLS_DIR, name, "SKILL.md")), name).toBe(true);
      const meta = frontmatter(name);
      expect(meta.name, name).toBe(name);
      expect(meta.description, name).not.toBe("");
    }
  });

  test("the AGENTS.md Capability skills table routes to every skill and only to existing skills", () => {
    const routed = new Set(referencedSkills(capabilitySkillsSection()));

    expect([...routed].sort()).toEqual(skillNames());
  });

  test("every skills/<name> reference in tracked docs points to an existing skill", () => {
    const known = new Set(skillNames());
    const files = execFileSync("git", ["ls-files", "*.md", "*.yaml", "*.yml"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);

    const broken = files.flatMap((file) =>
      referencedSkills(readFileSync(path.join(REPO_ROOT, file), "utf8"))
        .filter((name) => !known.has(name))
        .map((name) => `${file}: skills/${name}`),
    );

    expect(broken).toEqual([]);
  });

  test("the runtime term check catches each term and leaves review services and look-alike words alone", () => {
    expect(
      runtimeTermsIn("- 背景実行（`run_in_background`）で待つ\n- `cmux send` で送る").map(
        (hit) => hit.term,
      ),
    ).toEqual(["run_in_background", "cmux"]);
    expect(
      runtimeTermsIn(
        "CodeRabbitとCodexのレビュー、Devin Reviewのflagを読む。strategyやagyroは対象外",
      ),
    ).toEqual([]);
    expect(
      runtimeTermsIn(
        "`codex exec -s workspace-write -C <worktree>`\n`devin --prompt-file request.md -p`",
      ).map((hit) => hit.term),
    ).toEqual(["codex exec", "devin --"]);
  });

  test("AGENTS.md and skills name agent runtimes only through docs/agent-runtimes.md", () => {
    const files = [
      "AGENTS.md",
      ...execFileSync("git", ["ls-files", "skills/*.md"], { cwd: REPO_ROOT, encoding: "utf8" })
        .split("\n")
        .filter(Boolean),
    ];

    const found = files.flatMap((file) =>
      runtimeTermsIn(readFileSync(path.join(REPO_ROOT, file), "utf8")).map(
        ({ line, term }) => `${file}:${line}: ${term}`,
      ),
    );

    expect(
      found,
      "実行環境ごとの名前・コマンドは docs/agent-runtimes.md に移し、ここには仕組みだけを書く",
    ).toEqual([]);
  });

  // Claude Codeは .claude/skills/ のskillだけを一覧に出す。正本は skills/ のまま、symlinkで見せる。
  // ローカル導入の外部skillを禁止しないため、未追跡のsymlinkは検査対象外とする。
  test("every skill is exposed to Claude Code through a tracked .claude/skills symlink and no other tracked entries exist", () => {
    const linkDir = path.join(REPO_ROOT, ".claude", "skills");
    const tracked = execFileSync("git", ["ls-files", "-s", ".claude/skills"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [mode, , , file] = line.split(/\s+/);
        return { mode, name: path.basename(file) };
      });

    expect(tracked.map((entry) => entry.name).sort()).toEqual(skillNames());
    for (const { mode, name } of tracked) {
      expect(mode, name).toBe("120000");
      expect(
        lstatSync(path.join(linkDir, name)).isSymbolicLink(),
        `${name}: symlinkとしてcheckoutされていない。Windowsはsymlinkを作れる状態でcore.symlinks=trueにしてcheckoutし直す`,
      ).toBe(true);
      expect(readlinkSync(path.join(linkDir, name)), name).toBe(`../../skills/${name}`);
    }
  });
});
