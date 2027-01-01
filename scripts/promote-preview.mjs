#!/usr/bin/env node
/**
 * preview → main の昇格PRを準備する。既存の昇格PRの確認、取り込む範囲の集計、PR本文の雛形の出力、
 * `--create` のときだけPR作成までを行う。マージはしない（マージはユーザーが行う）。
 * 手順の意味は skills/preview-promotion の「B. 昇格PR」。判定条件の正本はこのscript。
 * GitHubへはREST（`gh api repos/...`）だけで問い合わせる。`gh pr` は内部でGraphQLを使い、
 * GraphQLを使えない実行環境では動かないため。
 *
 * 使い方:
 *   node scripts/promote-preview.mjs
 *   node scripts/promote-preview.mjs --create --title "release: <要約> を main に反映" --body-file <path>
 *
 *   --create     昇格PRを作る（base main・head preview。branchは作らない）。既存の昇格PRがあれば作らない
 *   --title      PRタイトル。`release: ` で始める
 *   --body-file  PR本文のファイル（--create では必須）。雛形の「（記入）」が残っていれば作らない
 *
 * 出力: `PROMOTE_PREVIEW status: EXISTING|READY|CREATED|NOTHING_TO_PROMOTE`
 * 終了コード: 0 EXISTING・READY・CREATED / 1 NOTHING_TO_PROMOTE（--create 時のみ）・引数エラー・gh/gitの失敗
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseRemoteRepository } from "./collect-pr-findings.mjs";

const TITLE_PREFIX = "release: ";
const BLANK = "（記入）";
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

/** subjectの最後の `(#123)` の番号。無ければnull。PRでなくIssueの番号のこともある。 */
export function pullNumberFromSubject(subject) {
  return [...subject.matchAll(/\(#(\d+)\)/g)].at(-1)?.[1] ?? null;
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
    `- 関連Issue: ${BLANK}`,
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
    `- 未検証の項目: ${BLANK}`,
    "",
    "## 検証",
    "",
    `- \`preview-deploy.yml\` の ${headSha} の結果: ${BLANK}`,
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
  if (parsed.create && parsed.bodyFile === undefined) {
    throw new Error("--create には、雛形の（記入）を埋めた本文を --body-file で指定してください");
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

/**
 * originのリポジトリ（`owner`・`owner/name`）。取り込む範囲をoriginのbranchから数えるので、
 * PRも同じリポジトリで探し、作る。
 */
function originRepository(git) {
  const parsed = parseRemoteRepository(git(["remote", "get-url", "origin"]));
  if (!parsed) throw new Error("originのURLから owner/name を読めない");
  return { owner: parsed.owner, fullName: `${parsed.owner}/${parsed.name}` };
}

function restJson(gh, args) {
  return JSON.parse(gh(["api", ...args]));
}

/** 取得できなければnull（番号がPRでない404を含む）。 */
function tryRestJson(gh, pathname) {
  try {
    return restJson(gh, [pathname]);
  } catch {
    return null;
  }
}

/**
 * commitを `preview` に取り込んだPR。件名の番号はIssueのことがあるので、commitから引いたPRを
 * 優先し、引けないときだけ件名の番号を使う。どちらも無ければnull。
 */
function resolvePull(gh, repository, { sha, subject }) {
  const merged = (tryRestJson(gh, `repos/${repository}/commits/${sha}/pulls`) ?? []).filter(
    (pull) => pull.merged_at && pull.base.ref === "preview",
  );
  const pull = merged.find((candidate) => candidate.merge_commit_sha === sha) ?? merged[0];
  if (pull) return { number: String(pull.number), title: pull.title };

  const number = pullNumberFromSubject(subject);
  if (number === null) return null;
  return { number, title: tryRestJson(gh, `repos/${repository}/pulls/${number}`)?.title ?? null };
}

/** 取り込むPR（重複は除く）と、PRに結びつかないcommitのsubjectに分ける。 */
function collectPulls(gh, repository, commits) {
  const pulls = new Map();
  const others = [];
  for (const commit of commits) {
    const pull = resolvePull(gh, repository, commit);
    if (pull === null) others.push(commit.subject);
    else if (!pulls.has(pull.number)) pulls.set(pull.number, pull);
  }
  return { pulls: [...pulls.values()], others };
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
  const repository = originRepository(git);
  const existing = restJson(gh, [
    `repos/${repository.fullName}/pulls?state=open&base=main&head=${repository.owner}:preview`,
  ]);
  if (existing.length > 0) {
    return result(
      "EXISTING",
      existing.map(
        (pull) => `既存の昇格PR: #${pull.number} ${pull.html_url}（新しく作らず、これを続ける）`,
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
  const commits = git(["log", "--first-parent", "--format=%H %s", "origin/main..origin/preview"])
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf(" ");
      return { sha: line.slice(0, separator), subject: line.slice(separator + 1) };
    });
  const { pulls, others } = collectPulls(gh, repository.fullName, commits);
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

  if (bodyFile === undefined || !existsSync(bodyFile)) {
    throw new Error(`--body-file が存在しない: ${bodyFile ?? "(未指定)"}`);
  }
  if (readFileSync(bodyFile, "utf8").includes(BLANK)) {
    throw new Error(`本文に雛形の${BLANK}が残っている。埋めてから作る: ${bodyFile}`);
  }
  const created = restJson(gh, [
    "--method",
    "POST",
    `repos/${repository.fullName}/pulls`,
    "-f",
    `title=${title}`,
    "-f",
    "head=preview",
    "-f",
    "base=main",
    "-F",
    `body=@${bodyFile}`,
  ]);
  lines.push("", `昇格PRを作った: ${created.html_url}（マージはユーザーが行う）`);
  return result("CREATED", lines);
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
