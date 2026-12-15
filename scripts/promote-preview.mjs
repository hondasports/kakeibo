#!/usr/bin/env node
/**
 * preview → main の昇格PRを準備する。既存の昇格PRの確認、取り込む範囲の集計、PR本文の雛形の出力、
 * `--create` のときだけPR作成までを行う。マージはしない（マージはユーザーが行う）。
 * 手順の意味は skills/preview-promotion の「B. 昇格PR」。判定条件の正本はこのscript。
 *
 * 使い方:
 *   node scripts/promote-preview.mjs
 *   node scripts/promote-preview.mjs --create --title "release: <要約> を main に反映" [--body-file <path>]
 *
 *   --create     昇格PRを作る（base main・head preview。branchは作らない）。既存の昇格PRがあれば作らない
 *   --title      PRタイトル。`release: ` で始める
 *   --body-file  PR本文のファイル。省略時は雛形をそのまま使う
 *
 * 出力: `PROMOTE_PREVIEW status: EXISTING|READY|CREATED|NOTHING_TO_PROMOTE`
 * 終了コード: 0 EXISTING・READY・CREATED / 1 NOTHING_TO_PROMOTE（--create 時のみ）・引数エラー・gh/gitの失敗
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TITLE_PREFIX = "release: ";
const UNKNOWN_TITLE = "（PRとしてタイトルを取得できなかった。Issue番号の可能性がある）";

/** 利用者に見える変化を作らないpath。 */
const NOT_USER_VISIBLE = [
  (file) => /\.test\.[^/]*$/.test(file),
  (file) => file.startsWith("e2e/"),
  (file) => file.startsWith("tests/"),
  (file) => file.startsWith("docs/"),
  (file) => file.endsWith(".md"),
  (file) => file.startsWith("skills/"),
];

export function isUserVisibleChange(file) {
  return !NOT_USER_VISIBLE.some((matches) => matches(file));
}

/** 各subjectの最後の `(#123)` からPR番号を拾う（重複は除く）。 */
export function extractPullNumbers(subjects) {
  const numbers = [];
  for (const subject of subjects) {
    const found = [...subject.matchAll(/\(#(\d+)\)/g)];
    const last = found.at(-1)?.[1];
    if (last && !numbers.includes(last)) numbers.push(last);
  }
  return numbers;
}

/** `(#123)` を持たないsubject（PRとして取り込まれていないcommit）。 */
export function subjectsWithoutNumber(subjects) {
  return subjects.filter((subject) => !/\(#\d+\)/.test(subject));
}

export function classifyChanges(files) {
  const convex = files.filter((file) => file.startsWith("convex/"));
  return {
    schema: files.filter((file) => file === "convex/schema.ts"),
    convex,
    authorization: convex.filter((file) => /auth|member|admin/i.test(path.posix.basename(file))),
    config: files.filter(
      (file) =>
        file === "vercel.json" ||
        file === "package.json" ||
        file.startsWith(".github/workflows/") ||
        /^\.env/.test(file),
    ),
  };
}

function presence(files) {
  return files.length === 0 ? "変更なし" : `変更あり: ${files.join(", ")}`;
}

export function buildBody({ baseSha, headSha, counts, pulls, others = [], classification }) {
  const related = pulls.map((pull) => `#${pull.number}`).join(", ") || "なし";
  const changes =
    [
      ...pulls.map((pull) => `- #${pull.number} ${pull.title ?? UNKNOWN_TITLE}`),
      ...others.map((subject) => `- ${subject}`),
    ].join("\n") || "- （取り込むcommitが無い）";
  return [
    "## 概要",
    "",
    `- 作成時の base: \`main\` ${baseSha}`,
    `- 作成時の head: \`preview\` ${headSha}`,
    `- main との差: main のみ ${counts.behind} commit、preview のみ ${counts.ahead} commit`,
    `- 関連PR: ${related}`,
    "- 関連Issue: （記入）",
    "",
    "## 変更内容",
    "",
    changes,
    "",
    "## リスク・確認事項",
    "",
    `- \`convex/schema.ts\`: ${presence(classification.schema)}`,
    `- \`convex/**\`: ${presence(classification.convex)}`,
    `- 認可まわり（\`convex/**\` の auth・member・admin を名前に含むファイル）: ${presence(classification.authorization)}`,
    `- \`vercel.json\`・\`.github/workflows/**\`・\`package.json\`・環境設定: ${presence(classification.config)}`,
    "- 未検証の項目: （記入）",
    "",
    "## 検証",
    "",
    `- \`preview-deploy.yml\` の ${headSha} の結果: （記入）`,
    "",
  ].join("\n");
}

export function parseArguments(args) {
  const parsed = { create: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = () => {
      index += 1;
      if (args[index] === undefined) throw new Error(`${arg} には値を指定してください`);
      return args[index];
    };
    if (arg === "--") continue;
    if (arg === "--create") parsed.create = true;
    else if (arg === "--title") parsed.title = value();
    else if (arg === "--body-file") parsed.bodyFile = value();
    else throw new Error(`未知の引数: ${arg}`);
  }
  if (parsed.create && parsed.title === undefined) {
    throw new Error("--create には --title を指定してください");
  }
  if (!parsed.create && (parsed.title !== undefined || parsed.bodyFile !== undefined)) {
    throw new Error("--title・--body-file は --create と一緒に指定してください");
  }
  if (parsed.title !== undefined && !parsed.title.startsWith(TITLE_PREFIX)) {
    throw new Error(`--title は "${TITLE_PREFIX}" で始めてください`);
  }
  return parsed;
}

/** git・ghを実行して標準出力を返す。失敗は例外。差し替え可能（unitテストで固定応答にする）。 */
export const runGit = (args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
export const runGh = (args) =>
  execFileSync("gh", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });

function fetchPullTitle(gh, number) {
  try {
    return JSON.parse(gh(["pr", "view", number, "--json", "title"])).title ?? null;
  } catch {
    return null;
  }
}

function result(status, lines, exitCode = 0) {
  return { status, lines, exitCode };
}

export function runPromotePreview({
  git = runGit,
  gh = runGh,
  create = false,
  title,
  bodyFile,
} = {}) {
  const existing = JSON.parse(
    gh([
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
    ]),
  );
  if (existing.length > 0) {
    return result(
      "EXISTING",
      existing.map(
        (pull) => `既存の昇格PR: #${pull.number} ${pull.url}（新しく作らず、これを続ける）`,
      ),
    );
  }

  git(["fetch", "origin", "preview", "main"]);
  const baseSha = git(["rev-parse", "origin/main"]).trim();
  const headSha = git(["rev-parse", "origin/preview"]).trim();
  const [behind, ahead] = git([
    "rev-list",
    "--left-right",
    "--count",
    "origin/main...origin/preview",
  ])
    .trim()
    .split(/\s+/)
    .map(Number);
  const counts = { behind, ahead };
  const lines = [
    `range: origin/main...origin/preview（main のみ ${behind} commit、preview のみ ${ahead} commit）`,
  ];

  if (ahead === 0) {
    lines.push("取り込む変更が無いので、昇格PRは作らない");
    return result("NOTHING_TO_PROMOTE", lines, create ? 1 : 0);
  }

  const stat = git(["diff", "--stat", "origin/main...origin/preview"]).trimEnd();
  const files = git(["diff", "--name-only", "--no-renames", "-z", "origin/main...origin/preview"])
    .split("\0")
    .filter(Boolean);
  const subjects = git(["log", "--first-parent", "--format=%s", "origin/main..origin/preview"])
    .split("\n")
    .filter(Boolean);
  const pulls = extractPullNumbers(subjects).map((number) => ({
    number,
    title: fetchPullTitle(gh, number),
  }));
  const others = subjectsWithoutNumber(subjects);
  const body = buildBody({
    baseSha,
    headSha,
    counts,
    pulls,
    others,
    classification: classifyChanges(files),
  });

  lines.push("", "diffstat:", stat, "", "取り込むPR（--first-parent）:");
  lines.push(...pulls.map((pull) => `  #${pull.number} ${pull.title ?? UNKNOWN_TITLE}`));
  if (others.length > 0) {
    lines.push(
      "",
      `PR番号を持たないcommit（${others.length}件）:`,
      ...others.map((subject) => `  ${subject}`),
    );
  }
  if (files.length > 0 && !files.some(isUserVisibleChange)) {
    lines.push(
      "",
      "WARNING: 取り込む変更はテスト・文書だけで、利用者に見える変化が無い（ユーザーの明示依頼が無ければ昇格PRを作らない）",
    );
  }

  if (!create) {
    lines.push("", "----- PR本文の雛形 -----", body, "----- ここまで -----");
    return result("READY", lines);
  }

  if (bodyFile !== undefined && !existsSync(bodyFile)) {
    throw new Error(`--body-file が存在しない: ${bodyFile}`);
  }
  const directory =
    bodyFile === undefined ? mkdtempSync(path.join(os.tmpdir(), "promote-preview-")) : null;
  try {
    let file = bodyFile;
    if (directory !== null) {
      file = path.join(directory, "body.md");
      writeFileSync(file, body);
    }
    const url = gh([
      "pr",
      "create",
      "--base",
      "main",
      "--head",
      "preview",
      "--title",
      title,
      "--body-file",
      file,
    ]).trim();
    lines.push("", `昇格PRを作った: ${url}（マージはユーザーが行う）`);
    return result("CREATED", lines);
  } finally {
    if (directory !== null) rmSync(directory, { recursive: true, force: true });
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const outcome = runPromotePreview(parseArguments(process.argv.slice(2)));
    console.log(`PROMOTE_PREVIEW status: ${outcome.status}`);
    for (const line of outcome.lines) console.log(line);
    process.exitCode = outcome.exitCode;
  } catch (error) {
    console.log("PROMOTE_PREVIEW status: FAIL");
    console.log(`error: ${error.message}`);
    process.exitCode = 1;
  }
}
