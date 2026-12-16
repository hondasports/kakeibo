#!/usr/bin/env node
/**
 * PRをマージしてよいかを最新HEADで判定し、その状態になるまで待つ（判定条件の正本はこのファイル）。
 * 外部commandは `gh` だけ。読み取りのみで、GitHubへ書き込まない。
 *
 * 使い方:
 *   node scripts/check-merge-ready.mjs --pr <番号> [--handled <ファイル>] [--require-codex-review]
 *     [--wait] [--interval-seconds <秒>] [--timeout-minutes <分>] [--after-merge] [--json] [--repo <owner/name>]
 *
 * - 判定ごとに `[ok|pending|blocked|skipped] <名前>: <理由>` を出し、最後の行に全体の結果
 *   `RESULT: READY|PENDING|BLOCKED` を出す。`--json` は同じ内容のJSONを標準出力に1つだけ出す。
 * - `--handled` は scripts/collect-pr-findings.mjs と同じ照合。渡さないと READY にならない。
 * - `--wait` は PENDING の間、間隔（既定30秒）をあけて判定を繰り返す。期限（既定60分）で打ち切る。
 *   途中経過は標準エラーへ出す。
 * - `--after-merge` はマージ後の確認。マージ済みであることと、マージ先の新しいSHAに対する
 *   baseのデプロイworkflowの結果だけを判定する。
 *
 * 終了コード: 0 READY / 1 BLOCKED・引数エラー・実行エラー / 2 PENDING（`--wait` は期限切れ）
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fetchPullRequestFindings, readHandledFile, toFindings } from "./collect-pr-findings.mjs";

export const EXIT_READY = 0;
export const EXIT_BLOCKED = 1;
export const EXIT_PENDING = 2;

const DEFAULT_INTERVAL_SECONDS = 30;
const DEFAULT_TIMEOUT_MINUTES = 60;

const SPEC_WORKFLOW = "pr-update-spec.yml";
// Codexのレビュー状態コメントを書く投稿者（GraphQLのloginは `[bot]` なし、RESTは `[bot]` 付き）
export const CODEX_BOT_LOGIN = "chatgpt-codex-connector";
const DEPLOY_WORKFLOWS = { preview: "preview-deploy.yml", main: "production-release.yml" };

const PR_FIELDS =
  "number,url,state,isDraft,mergeable,mergeStateStatus,headRefOid,baseRefOid,baseRefName,mergeCommit";

const judgment = (name, result, reason) => ({ name, result, reason });

// ---------------------------------------------------------------- 引数

export function parseArguments(argv) {
  const options = {
    pr: undefined,
    repo: undefined,
    handled: undefined,
    requireCodexReview: false,
    wait: false,
    afterMerge: false,
    json: false,
    intervalSeconds: DEFAULT_INTERVAL_SECONDS,
    timeoutMinutes: DEFAULT_TIMEOUT_MINUTES,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} には値を指定してください`);
      return next;
    };
    if (arg === "--") continue;
    else if (arg === "--pr") {
      options.pr = value();
      if (!/^\d+$/.test(options.pr))
        throw new Error(`--pr にはPR番号（整数）を指定してください: ${options.pr}`);
    } else if (arg === "--repo") {
      options.repo = value();
      if (!/^[^/\s]+\/[^/\s]+$/.test(options.repo)) {
        throw new Error(`--repo は owner/name 形式で指定してください: ${options.repo}`);
      }
    } else if (arg === "--handled") options.handled = value();
    else if (arg === "--require-codex-review") options.requireCodexReview = true;
    else if (arg === "--wait") options.wait = true;
    else if (arg === "--after-merge") options.afterMerge = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--interval-seconds") options.intervalSeconds = Number(value());
    else if (arg === "--timeout-minutes") options.timeoutMinutes = Number(value());
    else throw new Error(`未知の引数: ${arg}`);
  }
  if (!Number.isFinite(options.intervalSeconds) || options.intervalSeconds < 1) {
    throw new Error("--interval-seconds には1以上の数を指定してください");
  }
  if (!Number.isFinite(options.timeoutMinutes) || options.timeoutMinutes <= 0) {
    throw new Error("--timeout-minutes には正の数を指定してください");
  }
  return options;
}

// ---------------------------------------------------------------- gh

/** `gh` を実行する。終了コードに関わらず {status, stdout, stderr} を返す。 */
function defaultGh(args) {
  const result = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
  if (result.error) throw result.error;
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function defaultExecGraphql(gh) {
  return ({ query, variables }) => {
    const args = ["api", "graphql", "-f", `query=${query}`];
    for (const [key, value] of Object.entries(variables)) {
      if (value === null || value === undefined) continue;
      args.push(typeof value === "number" ? "-F" : "-f", `${key}=${value}`);
    }
    const result = gh(args);
    if (result.status !== 0)
      throw new Error(`gh api graphql が失敗しました: ${result.stderr.trim()}`);
    return JSON.parse(result.stdout).data;
  };
}

/** 成功（終了コード0）のJSON応答だけを返す。それ以外は例外。 */
function ghJson(gh, args) {
  const result = gh(args);
  if (result.status !== 0) {
    throw new Error(`gh ${args.slice(0, 3).join(" ")} が失敗しました: ${result.stderr.trim()}`);
  }
  return JSON.parse(result.stdout);
}

function resolveRepository(gh, repo) {
  if (repo) {
    const [owner, name] = repo.split("/");
    return { owner, name };
  }
  const parsed = ghJson(gh, ["repo", "view", "--json", "owner,name"]);
  return { owner: parsed.owner?.login, name: parsed.name };
}

// ---------------------------------------------------------------- 判定（純粋関数）

export function judgePullRequestState(pr) {
  if (pr.state !== "OPEN")
    return judgment("pr-state", "blocked", `PRがopenではありません（${pr.state}）`);
  if (pr.isDraft) return judgment("pr-state", "blocked", "PRがdraftです");
  return judgment("pr-state", "ok", "openでdraftではない");
}

export function judgeMergeable(pr) {
  if (pr.mergeable === "CONFLICTING") {
    return judgment("mergeable", "blocked", `conflictがあります（${pr.mergeStateStatus}）`);
  }
  if (pr.mergeable === "MERGEABLE") {
    return judgment("mergeable", "ok", `conflictなし（${pr.mergeStateStatus}）`);
  }
  return judgment("mergeable", "pending", `mergeableが未確定です（${pr.mergeable}）`);
}

/** checkの状態を ok / pending / blocked に写す。bucketが無ければstateから推定する。 */
function checkLevel(check) {
  const bucket = check.bucket ?? "";
  if (bucket === "pass" || bucket === "skipping") return "ok";
  if (bucket === "fail" || bucket === "cancel") return "blocked";
  if (bucket === "pending") return "pending";
  const state = String(check.state ?? "").toUpperCase();
  if (["SUCCESS", "SKIPPED", "NEUTRAL"].includes(state)) return "ok";
  if (["FAILURE", "CANCELLED", "TIMED_OUT", "ERROR", "STARTUP_FAILURE"].includes(state)) {
    return "blocked";
  }
  return "pending";
}

const LEVEL_RANK = { ok: 0, pending: 1, blocked: 2 };

/** 同名checkが複数あるときは最も悪い状態を採る。 */
function worstLevel(levels) {
  return levels.reduce(
    (worst, level) => (LEVEL_RANK[level] > LEVEL_RANK[worst] ? level : worst),
    "ok",
  );
}

export function judgeRequiredChecks(requiredContexts, checks) {
  if (requiredContexts.length === 0) {
    return judgment("required-checks", "skipped", "baseに必須checkの設定がありません");
  }
  const blocked = [];
  const pending = [];
  const unreported = [];
  for (const context of requiredContexts) {
    const matches = checks.filter((check) => check.name === context);
    if (matches.length === 0) {
      unreported.push(context);
      continue;
    }
    const level = worstLevel(matches.map(checkLevel));
    if (level === "blocked") blocked.push(context);
    else if (level === "pending") pending.push(context);
  }
  if (blocked.length > 0) {
    return judgment("required-checks", "blocked", `必須checkが失敗: ${blocked.join(", ")}`);
  }
  if (unreported.length > 0 || pending.length > 0) {
    const parts = [];
    if (unreported.length > 0) parts.push(`未報告: ${unreported.join(", ")}`);
    if (pending.length > 0) parts.push(`実行中: ${pending.join(", ")}`);
    return judgment(
      "required-checks",
      "pending",
      `必須checkが揃っていません（${parts.join(" / ")}）`,
    );
  }
  return judgment(
    "required-checks",
    "ok",
    `必須check ${requiredContexts.length}件が成功またはskip`,
  );
}

export function judgeAllChecks(checks) {
  if (checks.length === 0)
    return judgment("all-checks", "pending", "checkがまだ1件も報告されていません");
  const names = (level) =>
    checks.filter((check) => checkLevel(check) === level).map((check) => check.name);
  const blocked = names("blocked");
  const pending = names("pending");
  if (blocked.length > 0)
    return judgment("all-checks", "blocked", `失敗・cancelled: ${blocked.join(", ")}`);
  if (pending.length > 0) return judgment("all-checks", "pending", `実行中: ${pending.join(", ")}`);
  return judgment("all-checks", "ok", `全${checks.length}件が成功またはskip`);
}

/** 最新のworkflow run（createdAt最大。無ければ先頭）で判定する。 */
export function judgeWorkflowRun(name, workflow, runs) {
  if (runs.length === 0) return judgment(name, "pending", `${workflow} のrunがまだありません`);
  const latest = runs.reduce((a, b) =>
    String(b.createdAt ?? "") > String(a.createdAt ?? "") ? b : a,
  );
  if (latest.status !== "completed") {
    return judgment(name, "pending", `${workflow} が実行中です（${latest.status}）`);
  }
  if (latest.conclusion === "success" || latest.conclusion === "skipped") {
    return judgment(name, "ok", `${workflow} が${latest.conclusion}`);
  }
  return judgment(name, "blocked", `${workflow} が失敗しました（${latest.conclusion}）`);
}

export function judgeReviewThreads(findings) {
  const count = findings.unresolvedThreadCount;
  return count === 0
    ? judgment("review-threads", "ok", "未解決のreview threadなし")
    : judgment("review-threads", "blocked", `未解決のreview threadが${count}件`);
}

export function judgeFindings(findings) {
  if (!findings.handledProvided) {
    return judgment(
      "findings",
      "blocked",
      "未対応findingを照合できません。--handled <ファイル> を渡して再実行してください",
    );
  }
  return findings.unhandledCount === 0
    ? judgment("findings", "ok", "未対応findingなし")
    : judgment("findings", "blocked", `未対応findingが${findings.unhandledCount}件`);
}

const CODEX_STATE_PATTERN = /<!--\s*codex-review-state:v1\s+(\{.*?\})\s*-->/s;

/** PR会話コメントから codex-review-state の code_review（commit_sha・status）を読む。 */
export function parseCodexReviewStates(comments) {
  const states = [];
  for (const comment of comments) {
    const match = CODEX_STATE_PATTERN.exec(String(comment?.body ?? ""));
    if (!match) continue;
    try {
      const codeReview = JSON.parse(match[1]).code_review;
      if (codeReview) {
        states.push({
          commitSha: codeReview.commit_sha ?? null,
          status: codeReview.status ?? null,
        });
      }
    } catch {
      // 壊れた記載は無視する（読めなければ「無い」と同じ扱い）
    }
  }
  return states;
}

function isCodexBotComment(comment) {
  return String(comment?.author?.login ?? "").replace(/\[bot\]$/, "") === CODEX_BOT_LOGIN;
}

export function judgeCodexReview(comments, headSha) {
  // 一般ユーザーが同じ形式の記載を書いても完了とは扱わない
  const forHead = parseCodexReviewStates(comments.filter(isCodexBotComment)).filter(
    (state) => state.commitSha === headSha,
  );
  if (forHead.some((state) => state.status === "completed")) {
    return judgment("codex-review", "ok", "最新HEADのCodexレビューが完了");
  }
  if (forHead.length > 0) {
    const status = forHead.at(-1).status ?? "未開始";
    return judgment(
      "codex-review",
      "blocked",
      `最新HEADのCodexレビューが完了していません（status: ${status}）。PRに @codex review とコメントして再依頼`,
    );
  }
  return judgment(
    "codex-review",
    "pending",
    "最新HEADのCodexレビューがありません。未依頼なら PRに @codex review とコメントして依頼",
  );
}

export function summarize(judgments) {
  const results = judgments.map((j) => j.result);
  if (results.includes("blocked")) return "BLOCKED";
  if (results.includes("pending")) return "PENDING";
  return "READY";
}

// ---------------------------------------------------------------- 取得と判定の組み立て

function fetchRequiredContexts(gh, { owner, name }, base) {
  const contexts = new Set();
  const rules = ghJson(gh, ["api", `repos/${owner}/${name}/rules/branches/${base}`]);
  for (const rule of rules) {
    if (rule.type !== "required_status_checks") continue;
    for (const entry of rule.parameters?.required_status_checks ?? []) contexts.add(entry.context);
  }
  const protection = gh(["api", `repos/${owner}/${name}/branches/${base}`]);
  if (protection.status === 0) {
    const parsed = JSON.parse(protection.stdout);
    for (const context of parsed.protection?.required_status_checks?.contexts ?? []) {
      contexts.add(context);
    }
  } else if (!/404|not found|not protected/i.test(protection.stderr)) {
    throw new Error(`branch protectionを取得できません: ${protection.stderr.trim()}`);
  }
  return [...contexts];
}

function fetchChecks(gh, repoArg, number) {
  // gh pr checks は failure で1・pending で8を返しつつJSONを出力する
  const result = gh([
    "pr",
    "checks",
    String(number),
    ...repoArg,
    "--json",
    "name,state,bucket,workflow",
  ]);
  if (/no checks reported/i.test(result.stderr)) return [];
  if (result.stdout.trim() === "") {
    throw new Error(`gh pr checks が失敗しました: ${result.stderr.trim()}`);
  }
  return JSON.parse(result.stdout);
}

function fetchWorkflowRuns(gh, repoArg, workflow, sha, extraArgs = []) {
  return ghJson(gh, [
    "run",
    "list",
    ...repoArg,
    "--workflow",
    workflow,
    "--commit",
    sha,
    ...extraArgs,
    "--limit",
    "20",
    "--json",
    "status,conclusion,createdAt",
  ]);
}

/** PRを判定して { pr, head, base, result, judgments } を返す。 */
export async function evaluateMergeReady(options, deps = {}) {
  const gh = deps.gh ?? defaultGh;
  const execGraphql = deps.execGraphql ?? defaultExecGraphql(gh);
  const readHandled = deps.readHandled ?? readHandledFile;

  const repository = resolveRepository(gh, options.repo);
  const repoArg = ["--repo", `${repository.owner}/${repository.name}`];
  const pr = ghJson(gh, [
    "pr",
    "view",
    ...(options.pr ? [String(options.pr)] : []),
    ...repoArg,
    "--json",
    PR_FIELDS,
  ]);
  const base = pr.baseRefName;
  const judgments = [];

  if (options.afterMerge) {
    const merged = pr.state === "MERGED" && pr.mergeCommit?.oid;
    judgments.push(
      merged
        ? judgment("pr-merged", "ok", `マージ済み（${pr.mergeCommit.oid.slice(0, 7)}）`)
        : judgment("pr-merged", "blocked", `PRがまだマージされていません（${pr.state}）`),
    );
    if (merged) {
      const workflow = DEPLOY_WORKFLOWS[base];
      if (!workflow) {
        judgments.push(
          judgment("deploy", "blocked", `base ${base} のデプロイworkflowは未定義です`),
        );
      } else {
        const runs = fetchWorkflowRuns(gh, repoArg, workflow, pr.mergeCommit.oid, [
          // マージに伴う自動デプロイだけを見る（手動起動の別runを成功と取り違えない）
          "--event",
          "push",
          "--branch",
          base,
        ]);
        judgments.push(judgeWorkflowRun("deploy", workflow, runs));
      }
    }
  } else {
    judgments.push(judgePullRequestState(pr), judgeMergeable(pr));

    const required = fetchRequiredContexts(gh, repository, base);
    const checks = fetchChecks(gh, repoArg, pr.number);
    judgments.push(judgeRequiredChecks(required, checks), judgeAllChecks(checks));

    if (base === "preview") {
      judgments.push(
        judgeWorkflowRun(
          "pr-update-spec",
          SPEC_WORKFLOW,
          fetchWorkflowRuns(gh, repoArg, SPEC_WORKFLOW, pr.headRefOid),
        ),
      );
    } else {
      judgments.push(judgment("pr-update-spec", "skipped", `base ${base} は対象外`));
    }

    const collected = fetchPullRequestFindings({
      owner: repository.owner,
      name: repository.name,
      number: pr.number,
      execGraphql,
    });
    const handled = options.handled ? readHandled(options.handled) : undefined;
    const findings = toFindings({
      reviewThreads: collected.reviewThreads,
      reviews: collected.reviews,
      comments: collected.comments,
      handled,
    });
    judgments.push(judgeReviewThreads(findings), judgeFindings(findings));
    judgments.push(
      options.requireCodexReview
        ? judgeCodexReview(collected.comments, pr.headRefOid)
        : judgment("codex-review", "skipped", "--require-codex-review が未指定"),
    );
  }

  if (!options.afterMerge) {
    // 判定中にHEADやbaseが動いたら、古いHEADの結果でREADYにしない
    const latest = ghJson(gh, [
      "pr",
      "view",
      ...(options.pr ? [String(options.pr)] : []),
      ...repoArg,
      "--json",
      "headRefOid,baseRefOid",
    ]);
    if (latest.headRefOid !== pr.headRefOid || latest.baseRefOid !== pr.baseRefOid) {
      judgments.push(
        judgment("head-changed", "pending", "判定中にHEADまたはbaseが変わった。取り直す"),
      );
    }
  }

  return { pr: pr.number, head: pr.headRefOid, base, result: summarize(judgments), judgments };
}

// ---------------------------------------------------------------- 出力・待機

const EXIT_CODES = { READY: EXIT_READY, BLOCKED: EXIT_BLOCKED, PENDING: EXIT_PENDING };

function formatReport(report) {
  const lines = [`MERGE_READY: PR #${report.pr} base=${report.base} head=${report.head}`];
  for (const j of report.judgments) lines.push(`[${j.result}] ${j.name}: ${j.reason}`);
  lines.push(`RESULT: ${report.result}`);
  return lines.join("\n");
}

function pendingSummary(report) {
  const reasons = report.judgments
    .filter((j) => j.result === "pending")
    .map((j) => `${j.name}: ${j.reason}`);
  return `PENDING: ${reasons.join(" / ")}`;
}

export async function runCheckMergeReady(options, deps = {}) {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const log = deps.log ?? ((line) => console.log(line));
  const logError = deps.logError ?? ((line) => console.error(line));

  const deadline = now() + options.timeoutMinutes * 60_000;
  let report = await evaluateMergeReady(options, deps);
  while (options.wait && report.result === "PENDING") {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    logError(pendingSummary(report));
    await sleep(Math.min(options.intervalSeconds * 1000, remaining));
    // 待機で期限を過ぎたら、期限後の判定を結果にしない
    if (now() >= deadline) break;
    report = await evaluateMergeReady(options, deps);
  }
  log(
    options.json
      ? JSON.stringify({ ...report, exitCode: EXIT_CODES[report.result] })
      : formatReport(report),
  );
  return EXIT_CODES[report.result];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runCheckMergeReady(parseArguments(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = EXIT_BLOCKED;
  }
}
