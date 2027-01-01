import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EXIT_BLOCKED,
  EXIT_PENDING,
  EXIT_READY,
  evaluateMergeReady,
  judgeCodexReview,
  parseArguments,
  parseCodexReviewStates,
  runCheckMergeReady,
  toChecksFromRest,
  toPullRequestFromRest,
} from "./check-merge-ready.mjs";

const HEAD = "a".repeat(40);
const OLD_HEAD = "b".repeat(40);
const MERGE_SHA = "c".repeat(40);
const BASE_SHA = "d".repeat(40);
const NEW_HEAD = "e".repeat(40);

/** `gh` 1回分の応答。 */
const ok = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
const fail = (stderr, status = 1) => ({ status, stdout: "", stderr });
// Claude Codeのクラウドセッションで実際に返った応答（#1924）
const GRAPHQL_FORBIDDEN =
  "HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API (gh api repos/{owner}/{repo}/...)";
// ccr/review_threads を案内する版（#1931のIssueコメントに引用された、実際の応答。後半は略）
const GRAPHQL_FORBIDDEN_CCR =
  "HTTP 403: GitHub GraphQL is not available from Claude Code sessions. For review threads, auto-merge, and draft/ready-for-review use the CCR routes on api.github.com: GET /repos/{owner}/{repo}/pulls/{n}/ccr/review_threads, POST /repos/{owner}/{repo}/pulls/{n}/ccr/comments/{comment_id}/resolve (or /unresolve), ...";

function check(name, bucket, state = bucket.toUpperCase()) {
  return { name, bucket, state, workflow: "CI" };
}

function codexComment(
  state,
  { id = "IC_codex", updatedAt = "2026-12-15T00:00:00Z", login = "chatgpt-codex-connector" } = {},
) {
  // 実PR（#1807・#1809）のcodex-review-state:v1と同じ書式
  const payload = {
    code_review: {
      commit_sha: state.sha ?? null,
      has_any_findings: false,
      has_unresolved_findings: false,
      status: state.status ?? null,
    },
    security_review: {
      commit_sha: null,
      has_any_findings: null,
      has_unresolved_findings: null,
      status: null,
    },
  };
  return {
    id,
    body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ${JSON.stringify(payload)} -->\n\n<details>\n<summary><strong>Codex Review Summary</strong></summary>\n</details>`,
    url: `https://github.com/o/r/pull/7#${id}`,
    createdAt: updatedAt,
    updatedAt,
    author: { login },
  };
}

/** 全判定が通る既定の世界。テストは必要な部分だけ上書きする。 */
function makeWorld(over = {}) {
  return {
    pr: {
      number: 7,
      url: "https://github.com/o/r/pull/7",
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      mergeStateStatus: "CLEAN",
      headRefOid: HEAD,
      baseRefOid: BASE_SHA,
      baseRefName: "preview",
      mergeCommit: null,
    },
    rulesContexts: ["Lint", "Test"],
    protectionContexts: [],
    baseTips: [BASE_SHA],
    checks: [check("Lint", "pass"), check("Test", "pass"), check("CodeRabbit", "skipping")],
    noChecksReported: false,
    workflowRuns: {
      "pr-update-spec.yml": [
        { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:00:00Z" },
      ],
    },
    threads: [],
    reviews: [],
    comments: [],
    ...over,
  };
}

/** GraphQL形のworldを、RESTの応答（pulls・check-runs・comments等）に写す。 */
const BUCKET_TO_REST = {
  pass: { status: "completed", conclusion: "success" },
  skipping: { status: "completed", conclusion: "neutral" },
  fail: { status: "completed", conclusion: "failure" },
  cancel: { status: "completed", conclusion: "cancelled" },
  pending: { status: "in_progress", conclusion: null },
};

function restPull(pr) {
  return {
    number: pr.number,
    html_url: pr.url,
    title: "t",
    state: pr.state === "OPEN" ? "open" : "closed",
    merged: pr.state === "MERGED",
    merged_at: pr.state === "MERGED" ? "2026-12-15T00:00:00Z" : null,
    draft: pr.isDraft,
    mergeable: { MERGEABLE: true, CONFLICTING: false }[pr.mergeable] ?? null,
    mergeable_state: String(pr.mergeStateStatus).toLowerCase(),
    head: { sha: pr.headRefOid },
    base: { sha: pr.baseRefOid, ref: pr.baseRefName },
    merge_commit_sha: pr.mergeCommit?.oid ?? "f".repeat(40),
  };
}

const restUser = (author) => {
  const login = author?.login ?? "ghost";
  // RESTではbotのloginに [bot] が付く
  return login === "hondasports"
    ? { login, type: "User" }
    : { login: `${login}[bot]`, type: "Bot" };
};

function restReviewComments(threads) {
  const comments = [];
  let id = 1000;
  for (const thread of threads) {
    const rootId = id;
    thread.comments.nodes.forEach((node, index) => {
      comments.push({
        id,
        node_id: `${thread.id}_c${index}`,
        in_reply_to_id: index === 0 ? undefined : rootId,
        path: thread.path,
        line: thread.isOutdated ? null : thread.line,
        body: node.body,
        html_url: node.url,
        created_at: node.createdAt,
        updated_at: node.updatedAt,
        user: restUser(node.author),
      });
      id += 1;
    });
  }
  return comments;
}

function restRoute(world, endpoint) {
  const [pathname] = endpoint.split("?");
  if (/\/pulls\/\d+$/.test(pathname)) {
    // gh pr view の stub と同じく、最後の1件は返し続ける
    return world.prViews?.length > 1 ? world.prViews.shift() : (world.prViews?.[0] ?? world.pr);
  }
  if (pathname.endsWith("/comments") && pathname.includes("/pulls/"))
    return restReviewComments(world.threads);
  if (pathname.endsWith("/reviews")) {
    return world.reviews.map((review) => ({
      node_id: review.id,
      state: review.state,
      body: review.body,
      html_url: review.url,
      submitted_at: review.submittedAt,
      user: restUser(review.author),
    }));
  }
  if (pathname.endsWith("/comments") && pathname.includes("/issues/")) {
    return world.comments.map((comment) => ({
      node_id: comment.id,
      body: comment.body,
      html_url: comment.url,
      created_at: comment.createdAt,
      updated_at: comment.updatedAt,
      user: restUser(comment.author),
    }));
  }
  if (pathname.endsWith("/check-runs")) {
    return {
      check_runs: world.noChecksReported
        ? []
        : world.checks.map((c, index) => ({
            name: c.name,
            ...BUCKET_TO_REST[c.bucket],
            started_at: `2026-12-15T00:00:${String(index).padStart(2, "0")}Z`,
            check_suite: { id: 1 },
          })),
    };
  }
  if (pathname.endsWith("/status")) return { statuses: world.statuses ?? [] };
  if (pathname.endsWith("/actions/runs")) {
    return { workflow_runs: [{ check_suite_id: 1, name: "CI", event: "pull_request" }] };
  }
  return undefined;
}

function createGh(world) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    const [command, sub] = args;
    // GraphQLが使えない環境: 内部でGraphQLを使う呼び出しは403（`--json number` だけは通る）
    if (world.graphqlUnavailable) {
      const usesGraphql =
        (command === "api" && sub === "graphql") ||
        (command === "repo" && sub === "view") ||
        (command === "pr" && sub === "checks") ||
        (command === "pr" && sub === "view" && args.at(-1) !== "number");
      if (usesGraphql) return fail(world.graphqlForbidden?.(args) ?? GRAPHQL_FORBIDDEN);
    }
    // ローカル（api.github.com）と同じく、world.ccr が無ければ404
    if (command === "api" && String(sub).split("?")[0].endsWith("/ccr/review_threads")) {
      return world.ccr === undefined ? fail("gh: Not Found (HTTP 404)") : ok(world.ccr);
    }
    if (command === "repo" && sub === "view") return ok({ owner: { login: "o" }, name: "r" });
    if (command === "api" && sub !== "graphql") {
      const routed = restRoute(world, sub);
      if (routed !== undefined) {
        return ok(/\/pulls\/\d+$/.test(sub.split("?")[0]) ? restPull(routed) : routed);
      }
    }
    if (command === "pr" && sub === "view") {
      // world.prViews があれば、呼び出しごとに順に返す（判定中にHEADが動く状況を作る）
      return ok(
        world.prViews?.length > 1 ? world.prViews.shift() : (world.prViews?.[0] ?? world.pr),
      );
    }
    if (command === "pr" && sub === "checks") {
      if (world.noChecksReported) return fail("no checks reported on the 'x' branch");
      // gh は failure で1、pending で8を返しつつJSONを出力する
      const exit = world.checks.some((c) => c.bucket === "fail")
        ? 1
        : world.checks.some((c) => c.bucket === "pending")
          ? 8
          : 0;
      return { status: exit, stdout: JSON.stringify(world.checks), stderr: "" };
    }
    if (command === "api") {
      const endpoint = args[1];
      if (endpoint.includes("/rules/branches/")) {
        return ok([
          {
            type: "required_status_checks",
            parameters: {
              required_status_checks: world.rulesContexts.map((context) => ({ context })),
            },
          },
        ]);
      }
      if (endpoint.includes("/branches/")) {
        if (world.protectionContexts === null) return fail("gh: Branch not protected (HTTP 404)");
        return ok({
          commit: { sha: world.baseTips.length > 1 ? world.baseTips.shift() : world.baseTips[0] },
          protection: { required_status_checks: { contexts: world.protectionContexts } },
        });
      }
    }
    if (command === "run" && sub === "list") {
      const workflow = args[args.indexOf("--workflow") + 1];
      const commit = args[args.indexOf("--commit") + 1];
      const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
      calls.runCommits = [...(calls.runCommits ?? []), commit];
      calls.runFilters = [
        ...(calls.runFilters ?? []),
        { event: flag("--event"), branch: flag("--branch") },
      ];
      // gh の --event・--branch の絞り込みを再現する（フィールドを持たない固定データは対象外）
      const runs = (world.workflowRuns[workflow] ?? []).filter(
        (run) =>
          (flag("--event") === undefined ||
            run.event === undefined ||
            run.event === flag("--event")) &&
          (flag("--branch") === undefined ||
            run.headBranch === undefined ||
            run.headBranch === flag("--branch")),
      );
      return ok(runs);
    }
    throw new Error(`想定外のgh呼び出し: ${args.join(" ")}`);
  };
  gh.calls = calls;
  return gh;
}

function createGraphql(world) {
  return ({ query }) => {
    const pullRequest = { number: world.pr.number, url: world.pr.url, title: "t" };
    const connection = (nodes) => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });
    if (query.includes("reviewThreads")) pullRequest.reviewThreads = connection(world.threads);
    else if (query.includes("reviews(")) pullRequest.reviews = connection(world.reviews);
    else pullRequest.comments = connection(world.comments);
    return { repository: { pullRequest } };
  };
}

function createClock() {
  const clock = {
    time: 1_000_000,
    sleeps: [],
    now: () => clock.time,
    sleep: async (ms) => {
      clock.sleeps.push(ms);
      clock.time += ms;
    },
  };
  return clock;
}

function createDeps(world, over = {}) {
  const clock = createClock();
  return {
    gh: createGh(world),
    spawnListener: () => {
      throw new Error("unavailable");
    },
    // GraphQLが使えない世界では、本物の gh api graphql の経路（403を返すstub）を通す
    ...(world.graphqlUnavailable ? {} : { execGraphql: createGraphql(world) }),
    readRemotes: () => [{ name: "origin", url: "https://github.com/o/r.git" }],
    readHead: () => ({ owner: "o", branch: "feature/x" }),
    readHandled: () => new Map(),
    now: clock.now,
    sleep: clock.sleep,
    clock,
    ...over,
  };
}

function options(over = {}) {
  return {
    pr: "7",
    handled: "handled.txt",
    intervalSeconds: 30,
    timeoutMinutes: 60,
    ...over,
  };
}

function judgmentOf(report, name) {
  const found = report.judgments.find((j) => j.name === name);
  expect(found, `judgment ${name}`).toBeDefined();
  return found;
}

describe("parseArguments", () => {
  it("既定の間隔は30秒・期限は60分", () => {
    const parsed = parseArguments(["--pr", "7", "--wait"]);
    expect(parsed).toMatchObject({
      pr: "7",
      wait: true,
      intervalSeconds: 30,
      timeoutMinutes: 60,
      afterMerge: false,
      requireCodexReview: false,
      json: false,
    });
  });

  it("間隔・期限・handled・各フラグを受け取る", () => {
    const parsed = parseArguments([
      "--pr",
      "7",
      "--wait",
      "--interval-seconds",
      "5",
      "--timeout-minutes",
      "2",
      "--handled",
      "h.txt",
      "--require-codex-review",
      "--after-merge",
      "--json",
      "--repo",
      "o/r",
    ]);
    expect(parsed).toMatchObject({
      intervalSeconds: 5,
      timeoutMinutes: 2,
      handled: "h.txt",
      requireCodexReview: true,
      afterMerge: true,
      json: true,
      repo: "o/r",
    });
  });

  it("不正な引数はエラーにする", () => {
    expect(() => parseArguments(["--pr", "7", "--bogus"])).toThrow("未知の引数");
    expect(() => parseArguments(["--pr"])).toThrow("--pr");
    expect(() => parseArguments(["--pr", "abc"])).toThrow("--pr");
    expect(() => parseArguments(["--pr", "7", "--interval-seconds", "0"])).toThrow(
      "--interval-seconds",
    );
    expect(() => parseArguments(["--pr", "7", "--timeout-minutes", "-1"])).toThrow(
      "--timeout-minutes",
    );
    expect(() => parseArguments(["--pr", "7", "--repo", "bad"])).toThrow("--repo");
  });
});

describe("evaluateMergeReady: 全て満たす", () => {
  it("READYになり、preview向けは pr-update-spec も判定する", async () => {
    const world = makeWorld();
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("READY");
    expect(report.head).toBe(HEAD);
    expect(report.judgments.map((j) => j.name)).toEqual([
      "pr-state",
      "mergeable",
      "required-checks",
      "all-checks",
      "pr-update-spec",
      "review-threads",
      "findings",
      "codex-review",
    ]);
    expect(judgmentOf(report, "pr-update-spec").result).toBe("ok");
    expect(judgmentOf(report, "codex-review").result).toBe("skipped");
  });

  it("最新HEADのshaでrunを探す", async () => {
    const world = makeWorld();
    const deps = createDeps(world);
    await evaluateMergeReady(options(), deps);
    expect(deps.gh.calls.runCommits).toEqual([HEAD]);
  });
});

describe("pr-state", () => {
  it("draftはBLOCKED", async () => {
    const world = makeWorld({ pr: { ...makeWorld().pr, isDraft: true } });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("BLOCKED");
    expect(judgmentOf(report, "pr-state")).toMatchObject({ result: "blocked" });
    expect(judgmentOf(report, "pr-state").reason).toContain("draft");
  });

  it("open以外（MERGED・CLOSED）はBLOCKED", async () => {
    for (const state of ["MERGED", "CLOSED"]) {
      const world = makeWorld({ pr: { ...makeWorld().pr, state } });
      const report = await evaluateMergeReady(options(), createDeps(world));
      expect(report.result, state).toBe("BLOCKED");
      expect(judgmentOf(report, "pr-state").reason).toContain(state);
    }
  });
});

describe("mergeable", () => {
  it("UNKNOWNはPENDING", async () => {
    const world = makeWorld({
      pr: { ...makeWorld().pr, mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" },
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "mergeable").result).toBe("pending");
    expect(report.result).toBe("PENDING");
  });

  it("CONFLICTINGはBLOCKED", async () => {
    const world = makeWorld({
      pr: { ...makeWorld().pr, mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" },
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "mergeable").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("BEHINDだけではBLOCKEDにしない", async () => {
    const world = makeWorld({ pr: { ...makeWorld().pr, mergeStateStatus: "BEHIND" } });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "mergeable").result).toBe("ok");
    expect(report.result).toBe("READY");
  });
});

describe("required-checks", () => {
  it("必須checkが未報告ならPENDING", async () => {
    const world = makeWorld({ checks: [check("Lint", "pass")] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    const judgment = judgmentOf(report, "required-checks");
    expect(judgment.result).toBe("pending");
    expect(judgment.reason).toContain("Test");
    expect(report.result).toBe("PENDING");
  });

  it("必須checkがfailureならBLOCKED、cancelledもBLOCKED", async () => {
    for (const bucket of ["fail", "cancel"]) {
      const world = makeWorld({ checks: [check("Lint", "pass"), check("Test", bucket)] });
      const report = await evaluateMergeReady(options(), createDeps(world));
      expect(judgmentOf(report, "required-checks").result, bucket).toBe("blocked");
      expect(report.result, bucket).toBe("BLOCKED");
    }
  });

  it("必須checkが実行中ならPENDING", async () => {
    const world = makeWorld({ checks: [check("Lint", "pass"), check("Test", "pending")] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "required-checks").result).toBe("pending");
  });

  it("必須checkがskipならok", async () => {
    const world = makeWorld({ checks: [check("Lint", "pass"), check("Test", "skipping")] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "required-checks").result).toBe("ok");
    expect(report.result).toBe("READY");
  });

  it("rulesetとbranch protectionの必須checkを合わせて未報告を拾う", async () => {
    const world = makeWorld({ protectionContexts: ["Lint", "Vercel"] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    const judgment = judgmentOf(report, "required-checks");
    expect(judgment.result).toBe("pending");
    expect(judgment.reason).toContain("Vercel");
    expect(judgment.reason).not.toContain("Lint");
  });

  it("branch protectionが404でも落ちずrulesetだけで判定する", async () => {
    const world = makeWorld({ protectionContexts: null });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.baseTipSha).toBeNull();
    expect(judgmentOf(report, "required-checks").result).toBe("ok");
  });

  it("必須checkが無いときはskipped", async () => {
    const world = makeWorld({ rulesContexts: [], protectionContexts: [] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "required-checks").result).toBe("skipped");
  });

  it("checkが1件も報告されていなければPENDING", async () => {
    const world = makeWorld({ checks: [], noChecksReported: true });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "required-checks").result).toBe("pending");
    expect(judgmentOf(report, "all-checks").result).toBe("pending");
  });
});

describe("all-checks", () => {
  it("必須でないcheckのfailureもBLOCKED", async () => {
    const world = makeWorld({
      checks: [check("Lint", "pass"), check("Test", "pass"), check("Vercel", "fail")],
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "required-checks").result).toBe("ok");
    const judgment = judgmentOf(report, "all-checks");
    expect(judgment.result).toBe("blocked");
    expect(judgment.reason).toContain("Vercel");
  });

  it("必須でないcheckが実行中ならPENDING", async () => {
    const world = makeWorld({
      checks: [check("Lint", "pass"), check("Test", "pass"), check("E2E", "pending")],
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "all-checks").result).toBe("pending");
  });
});

describe("pr-update-spec", () => {
  it("最新HEADのrunが無ければPENDING", async () => {
    const world = makeWorld({ workflowRuns: {} });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "pr-update-spec").result).toBe("pending");
  });

  it("実行中ならPENDING、失敗ならBLOCKED", async () => {
    const running = makeWorld({
      workflowRuns: {
        "pr-update-spec.yml": [
          { status: "in_progress", conclusion: "", createdAt: "2026-12-15T00:00:00Z" },
        ],
      },
    });
    expect(
      judgmentOf(await evaluateMergeReady(options(), createDeps(running)), "pr-update-spec").result,
    ).toBe("pending");

    const failed = makeWorld({
      workflowRuns: {
        "pr-update-spec.yml": [
          { status: "completed", conclusion: "failure", createdAt: "2026-12-15T00:00:00Z" },
        ],
      },
    });
    expect(
      judgmentOf(await evaluateMergeReady(options(), createDeps(failed)), "pr-update-spec").result,
    ).toBe("blocked");
  });

  it("本文編集で再実行されたときは新しい方のrunで判定する", async () => {
    const world = makeWorld({
      workflowRuns: {
        "pr-update-spec.yml": [
          { status: "completed", conclusion: "failure", createdAt: "2026-12-15T00:00:00Z" },
          { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:05:00Z" },
        ],
      },
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "pr-update-spec").result).toBe("ok");
  });

  it("base mainでは判定せずskipped", async () => {
    const world = makeWorld({
      pr: { ...makeWorld().pr, baseRefName: "main" },
      workflowRuns: {},
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "pr-update-spec").result).toBe("skipped");
    expect(report.result).toBe("READY");
  });
});

describe("review-threads", () => {
  it("未解決threadが1件あればBLOCKED、解決済みだけならok", async () => {
    const thread = (id, isResolved) => ({
      id,
      isResolved,
      isOutdated: false,
      path: "a.ts",
      line: 1,
      comments: {
        pageInfo: { hasNextPage: false },
        nodes: [
          {
            author: { login: "bot" },
            body: "指摘",
            url: "u",
            createdAt: "2026-12-15T00:00:00Z",
            updatedAt: "2026-12-15T00:00:00Z",
          },
        ],
      },
    });
    const resolved = makeWorld({ threads: [thread("t1", true)] });
    expect(
      judgmentOf(await evaluateMergeReady(options(), createDeps(resolved)), "review-threads")
        .result,
    ).toBe("ok");

    const open = makeWorld({ threads: [thread("t1", true), thread("t2", false)] });
    const report = await evaluateMergeReady(options(), createDeps(open));
    expect(judgmentOf(report, "review-threads")).toMatchObject({ result: "blocked" });
    expect(judgmentOf(report, "review-threads").reason).toContain("1");
    expect(report.result).toBe("BLOCKED");
  });
});

describe("findings（--handled）", () => {
  const reviewComment = {
    id: "IC_review_1",
    body: "指摘です",
    url: "u",
    createdAt: "2026-12-15T00:00:00Z",
    updatedAt: "2026-12-15T00:01:00Z",
    author: { login: "bot" },
  };

  it("--handled が無ければREADYにしない", async () => {
    const world = makeWorld();
    const report = await evaluateMergeReady(options({ handled: undefined }), createDeps(world));
    expect(judgmentOf(report, "findings").result).toBe("blocked");
    expect(judgmentOf(report, "findings").reason).toContain("--handled");
    expect(report.result).not.toBe("READY");
  });

  it("未対応のfindingが残っていればBLOCKED", async () => {
    const world = makeWorld({ comments: [reviewComment] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "findings").result).toBe("blocked");
    expect(judgmentOf(report, "findings").reason).toContain("1");
  });

  it("handled記録のupdatedAtが一致すればok、古ければ未対応のまま", async () => {
    const world = makeWorld({ comments: [reviewComment] });
    const matching = createDeps(world, {
      readHandled: () => new Map([["IC_review_1", reviewComment.updatedAt]]),
    });
    expect(judgmentOf(await evaluateMergeReady(options(), matching), "findings").result).toBe("ok");

    const stale = createDeps(world, {
      readHandled: () => new Map([["IC_review_1", "2026-12-14T00:00:00Z"]]),
    });
    expect(judgmentOf(await evaluateMergeReady(options(), stale), "findings").result).toBe(
      "blocked",
    );
  });

  it("handledファイルのpathをreadHandledへ渡す", async () => {
    const seen = [];
    const deps = createDeps(makeWorld(), {
      readHandled: (file) => {
        seen.push(file);
        return new Map();
      },
    });
    await evaluateMergeReady(options({ handled: "/x/handled.txt" }), deps);
    expect(seen).toEqual(["/x/handled.txt"]);
  });
});

describe("codex-review", () => {
  it("書式: codex-review-state:v1 のcode_reviewからsha・statusを読む", () => {
    const states = parseCodexReviewStates([
      codexComment({ sha: HEAD, status: "completed" }),
      { id: "x", body: "ふつうのコメント" },
      { id: "y", body: "<!-- codex-review-state:v1 {壊れたJSON -->" },
    ]);
    expect(states).toEqual([{ commitSha: HEAD, status: "completed" }]);
  });

  it("最新HEADでcompletedならok", () => {
    const j = judgeCodexReview([codexComment({ sha: HEAD, status: "completed" })], HEAD);
    expect(j.result).toBe("ok");
  });

  it("commit_shaが古ければPENDING", () => {
    const j = judgeCodexReview([codexComment({ sha: OLD_HEAD, status: "completed" })], HEAD);
    expect(j.result).toBe("pending");
    expect(j.reason).toContain("@codex review");
  });

  it("コメントが無ければPENDING", () => {
    expect(judgeCodexReview([], HEAD).result).toBe("pending");
  });

  it("最新HEADでstatusがcompleted以外（failed）ならBLOCKED", () => {
    const j = judgeCodexReview([codexComment({ sha: HEAD, status: "failed" })], HEAD);
    expect(j.result).toBe("blocked");
  });

  it("古いshaのcompletedが残っていても、最新HEADのfailedは見逃さない", () => {
    const j = judgeCodexReview(
      [
        codexComment({ sha: OLD_HEAD, status: "completed" }, { id: "a" }),
        codexComment({ sha: HEAD, status: "failed" }, { id: "b" }),
      ],
      HEAD,
    );
    expect(j.result).toBe("blocked");
  });

  it("Codexのbot以外が書いた同じ形式のコメントは採用しない", () => {
    const forged = codexComment({ sha: HEAD, status: "completed" }, { login: "someone" });
    expect(judgeCodexReview([forged], HEAD).result).toBe("pending");
    const noAuthor = { ...forged, author: null };
    expect(judgeCodexReview([noAuthor], HEAD).result).toBe("pending");
  });

  it("botのloginは [bot] 付き（REST形式）でも採用する", () => {
    const comment = codexComment(
      { sha: HEAD, status: "completed" },
      { login: "chatgpt-codex-connector[bot]" },
    );
    expect(judgeCodexReview([comment], HEAD).result).toBe("ok");
  });

  it("偽のcompletedがあっても、本物の最新HEADのfailedを見逃さない", () => {
    const j = judgeCodexReview(
      [
        codexComment({ sha: HEAD, status: "completed" }, { id: "a", login: "someone" }),
        codexComment({ sha: HEAD, status: "failed" }, { id: "b" }),
      ],
      HEAD,
    );
    expect(j.result).toBe("blocked");
  });

  it("--require-codex-review のときだけ判定に含める", async () => {
    const stale = makeWorld({
      comments: [codexComment({ sha: OLD_HEAD, status: "completed" })],
    });
    const withFlag = await evaluateMergeReady(
      options({ requireCodexReview: true }),
      createDeps(stale, { readHandled: () => new Map([["IC_codex", "2026-12-15T00:00:00Z"]]) }),
    );
    expect(judgmentOf(withFlag, "codex-review").result).toBe("pending");
    expect(withFlag.result).toBe("PENDING");

    const fresh = makeWorld({
      comments: [codexComment({ sha: HEAD, status: "completed" })],
    });
    const done = await evaluateMergeReady(
      options({ requireCodexReview: true }),
      createDeps(fresh, { readHandled: () => new Map([["IC_codex", "2026-12-15T00:00:00Z"]]) }),
    );
    expect(judgmentOf(done, "codex-review").result).toBe("ok");
    expect(done.result).toBe("READY");

    const without = await evaluateMergeReady(
      options(),
      createDeps(stale, { readHandled: () => new Map([["IC_codex", "2026-12-15T00:00:00Z"]]) }),
    );
    expect(judgmentOf(without, "codex-review").result).toBe("skipped");
    expect(without.result).toBe("READY");
  });
});

describe("全体の結果", () => {
  it("BLOCKEDとPENDINGが混在したらBLOCKEDを優先する", async () => {
    const world = makeWorld({
      checks: [check("Lint", "fail"), check("Test", "pending")],
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("BLOCKED");
  });
});

describe("判定中のHEAD変更", () => {
  it("判定中にHEADが変わったらREADYにせずPENDING", async () => {
    const world = makeWorld();
    world.prViews = [world.pr, { ...world.pr, headRefOid: NEW_HEAD }];
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("PENDING");
    expect(report.head).toBe(HEAD);
    const changed = judgmentOf(report, "head-changed");
    expect(changed.result).toBe("pending");
    expect(changed.reason).toContain("HEADまたはbaseが変わった");
  });

  it("判定中にbaseが進んだ場合もPENDING", async () => {
    const world = makeWorld();
    world.prViews = [world.pr, { ...world.pr, baseRefOid: "f".repeat(40) }];
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("PENDING");
    expect(judgmentOf(report, "head-changed").result).toBe("pending");
  });

  it.each([true, false])("検証後のbase更新を通知してREADYを保つ (json=%s)", async (json) => {
    const tip = "e".repeat(40);
    const lines = [];
    const code = await runCheckMergeReady(options({ json }), {
      ...createDeps(makeWorld({ baseTips: [tip] })),
      log: (line) => lines.push(line),
    });
    expect(code).toBe(0);
    if (json) {
      expect(JSON.parse(lines[0])).toMatchObject({
        baseSha: BASE_SHA,
        baseTipSha: tip,
        baseWarning: expect.stringContaining("影響する検証を取り直す"),
      });
    } else {
      expect(lines[0]).toContain(`baseSha=${BASE_SHA} baseTipSha=${tip}`);
      expect(lines.join("\n")).toContain("影響する検証を取り直す");
    }
  });

  it.each([true, false])(
    "PRのbaseが同じでも先端が動けばPENDING (REST=%s)",
    async (graphqlUnavailable) => {
      const world = makeWorld({ graphqlUnavailable, baseTips: [BASE_SHA, "e".repeat(40)] });
      const report = await evaluateMergeReady(options(), createDeps(world));
      expect(report.result).toBe("PENDING");
      expect(judgmentOf(report, "head-changed").result).toBe("pending");
    },
  );

  it("変わらなければ判定を増やさない", async () => {
    const world = makeWorld();
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options(), deps);
    expect(deps.gh.calls.filter((args) => args[1] === "repos/o/r/branches/preview")).toHaveLength(
      2,
    );
    expect(report.baseTipSha).toBe(BASE_SHA);
    expect(report.baseWarning).toBeUndefined();
    expect(report.judgments.some((j) => j.name === "head-changed")).toBe(false);
    expect(report.result).toBe("READY");
  });

  it("BLOCKEDの判定はHEADが変わっても隠さない", async () => {
    const world = makeWorld({ pr: { ...makeWorld().pr, isDraft: true } });
    world.prViews = [world.pr, { ...world.pr, headRefOid: NEW_HEAD }];
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("BLOCKED");
  });

  it.each([true, false])("判定時のbase SHAを出力する (json=%s)", async (json) => {
    const lines = [];
    const world = makeWorld();
    world.prViews = [world.pr, { ...world.pr, baseRefOid: "f".repeat(40) }];
    await runCheckMergeReady(options({ json }), {
      ...createDeps(world),
      log: (l) => lines.push(l),
    });
    if (json) expect(JSON.parse(lines[0]).baseSha).toBe(BASE_SHA);
    else expect(lines[0]).toContain(`baseSha=${BASE_SHA}`);
  });

  it("出力の1行目と--jsonに判定したHEADの完全なSHAを含める", async () => {
    const lines = [];
    await runCheckMergeReady(options(), { ...createDeps(makeWorld()), log: (l) => lines.push(l) });
    expect(lines.join("\n").split("\n")[0]).toContain(`head=${HEAD}`);

    const json = [];
    await runCheckMergeReady(options({ json: true }), {
      ...createDeps(makeWorld()),
      log: (l) => json.push(l),
    });
    expect(JSON.parse(json[0]).head).toBe(HEAD);
  });
});

describe("--after-merge", () => {
  function mergedWorld(base, runs) {
    return makeWorld({
      pr: {
        ...makeWorld().pr,
        state: "MERGED",
        baseRefName: base,
        mergeCommit: { oid: MERGE_SHA },
      },
      workflowRuns: runs,
    });
  }

  it("previewはpreview-deploy.ymlのrunが成功ならREADY（マージ先のSHAで探す）", async () => {
    const world = mergedWorld("preview", {
      "preview-deploy.yml": [
        { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:00:00Z" },
      ],
    });
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options({ afterMerge: true }), deps);
    expect(report.result).toBe("READY");
    expect(report.judgments.map((j) => j.name)).toEqual(["pr-merged", "deploy"]);
    expect(deps.gh.calls.runCommits).toEqual([MERGE_SHA]);
  });

  it("mainはproduction-release.ymlを見る", async () => {
    const world = mergedWorld("main", {
      "production-release.yml": [
        { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:00:00Z" },
      ],
      "preview-deploy.yml": [
        { status: "completed", conclusion: "failure", createdAt: "2026-12-15T00:00:00Z" },
      ],
    });
    const report = await evaluateMergeReady(options({ afterMerge: true }), createDeps(world));
    expect(report.result).toBe("READY");
    expect(judgmentOf(report, "deploy").reason).toContain("production-release.yml");
  });

  it("runが失敗ならBLOCKED、実行中・未実行ならPENDING", async () => {
    const failed = mergedWorld("preview", {
      "preview-deploy.yml": [
        { status: "completed", conclusion: "failure", createdAt: "2026-12-15T00:00:00Z" },
      ],
    });
    expect(
      (await evaluateMergeReady(options({ afterMerge: true }), createDeps(failed))).result,
    ).toBe("BLOCKED");

    const running = mergedWorld("preview", {
      "preview-deploy.yml": [{ status: "in_progress", conclusion: "", createdAt: "x" }],
    });
    expect(
      (await evaluateMergeReady(options({ afterMerge: true }), createDeps(running))).result,
    ).toBe("PENDING");

    const none = mergedWorld("preview", {});
    expect((await evaluateMergeReady(options({ afterMerge: true }), createDeps(none))).result).toBe(
      "PENDING",
    );
  });

  it("デプロイrunはpushイベントかつbase branchのものだけを見る", async () => {
    const world = mergedWorld("preview", {
      "preview-deploy.yml": [
        { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:00:00Z" },
      ],
    });
    const deps = createDeps(world);
    await evaluateMergeReady(options({ afterMerge: true }), deps);
    expect(deps.gh.calls.runFilters).toEqual([{ event: "push", branch: "preview" }]);
  });

  it("同じSHAでpushのrunが失敗し、手動起動（workflow_dispatch）のrunが成功してもBLOCKED", async () => {
    const world = mergedWorld("preview", {
      "preview-deploy.yml": [
        {
          status: "completed",
          conclusion: "failure",
          createdAt: "2026-12-15T00:00:00Z",
          event: "push",
          headBranch: "preview",
        },
        {
          status: "completed",
          conclusion: "success",
          createdAt: "2026-12-15T00:30:00Z",
          event: "workflow_dispatch",
          headBranch: "preview",
        },
      ],
    });
    const report = await evaluateMergeReady(options({ afterMerge: true }), createDeps(world));
    expect(judgmentOf(report, "deploy").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("pr-update-spec の判定にはpush・branchの絞り込みを付けない", async () => {
    const deps = createDeps(makeWorld());
    await evaluateMergeReady(options(), deps);
    expect(deps.gh.calls.runFilters).toEqual([{ event: undefined, branch: undefined }]);
  });

  it("まだマージされていないPRはBLOCKED", async () => {
    const world = makeWorld();
    const report = await evaluateMergeReady(options({ afterMerge: true }), createDeps(world));
    expect(judgmentOf(report, "pr-merged").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("マージ前の判定（check・thread等）は見ない", async () => {
    const world = mergedWorld("preview", {
      "preview-deploy.yml": [
        { status: "completed", conclusion: "success", createdAt: "2026-12-15T00:00:00Z" },
      ],
    });
    world.checks = [check("Lint", "fail")];
    const deps = createDeps(world);
    const report = await evaluateMergeReady(
      options({ afterMerge: true, handled: undefined }),
      deps,
    );
    expect(report.result).toBe("READY");
    expect(deps.gh.calls.some((args) => args[0] === "pr" && args[1] === "checks")).toBe(false);
  });
});

describe("runCheckMergeReady", () => {
  function capture() {
    const lines = [];
    return { lines, log: (line) => lines.push(line), logError: () => {} };
  }

  it("終了コードは READY=0・BLOCKED=1・PENDING=2", async () => {
    const cases = [
      [makeWorld(), EXIT_READY],
      [makeWorld({ pr: { ...makeWorld().pr, isDraft: true } }), EXIT_BLOCKED],
      [makeWorld({ checks: [check("Lint", "pass")] }), EXIT_PENDING],
    ];
    expect([EXIT_READY, EXIT_BLOCKED, EXIT_PENDING]).toEqual([0, 1, 2]);
    for (const [world, expected] of cases) {
      const out = capture();
      const code = await runCheckMergeReady(options(), { ...createDeps(world), log: out.log });
      expect(code).toBe(expected);
    }
  });

  it("文字列出力は判定ごとの1行と、最後に全体の結果1行", async () => {
    const world = makeWorld({ checks: [check("Lint", "pass")] });
    const out = capture();
    await runCheckMergeReady(options(), { ...createDeps(world), log: out.log });
    const text = out.lines.join("\n").split("\n");
    expect(text.at(-1)).toBe("RESULT: PENDING");
    expect(text.some((line) => line.startsWith("[pending] required-checks:"))).toBe(true);
    expect(text.some((line) => line.startsWith("[ok] pr-state:"))).toBe(true);
  });

  it("--json は同じ内容をJSON1つで出す", async () => {
    const world = makeWorld({ checks: [check("Lint", "pass")] });
    const out = capture();
    const code = await runCheckMergeReady(options({ json: true }), {
      ...createDeps(world),
      log: out.log,
    });
    expect(code).toBe(EXIT_PENDING);
    expect(out.lines).toHaveLength(1);
    const parsed = JSON.parse(out.lines[0]);
    expect(parsed).toMatchObject({ pr: 7, head: HEAD, base: "preview", result: "PENDING" });
    expect(parsed.judgments.find((j) => j.name === "required-checks")).toMatchObject({
      result: "pending",
    });
  });

  describe("--wait", () => {
    it("PENDINGからREADYに変わると0で終わり、既定の30秒間隔で待つ", async () => {
      const world = makeWorld({ checks: [check("Lint", "pass"), check("Test", "pending")] });
      const deps = createDeps(world);
      const sleepAndFlip = async (ms) => {
        await deps.clock.sleep(ms);
        world.checks = [check("Lint", "pass"), check("Test", "pass")];
      };
      const out = capture();
      const code = await runCheckMergeReady(options({ wait: true }), {
        ...deps,
        sleep: sleepAndFlip,
        log: out.log,
      });
      expect(code).toBe(EXIT_READY);
      expect(deps.clock.sleeps).toEqual([30_000]);
      expect(out.lines.join("\n").split("\n").at(-1)).toBe("RESULT: READY");
    });

    it("BLOCKEDになったら待たずに1で終わる", async () => {
      const world = makeWorld({ checks: [check("Lint", "fail"), check("Test", "pass")] });
      const deps = createDeps(world);
      const code = await runCheckMergeReady(options({ wait: true }), { ...deps, log: () => {} });
      expect(code).toBe(EXIT_BLOCKED);
      expect(deps.clock.sleeps).toEqual([]);
    });

    it("期限切れは2で終わる（時計は差し替えで実時間を使わない）", async () => {
      const world = makeWorld({ checks: [check("Lint", "pass")] });
      const deps = createDeps(world);
      const out = capture();
      const code = await runCheckMergeReady(
        options({ wait: true, intervalSeconds: 20, timeoutMinutes: 1 }),
        { ...deps, log: out.log },
      );
      expect(code).toBe(EXIT_PENDING);
      expect(deps.clock.sleeps).toEqual([20_000, 20_000, 20_000]);
      expect(out.lines.join("\n").split("\n").at(-1)).toBe("RESULT: PENDING");
    });

    it("1回の判定に時間がかかり、待機後に期限を過ぎたら次の判定を始めず2で終わる", async () => {
      const world = makeWorld({ checks: [check("Lint", "pass")] });
      const deps = createDeps(world);
      const baseGh = deps.gh;
      let evaluations = 0;
      const slowGh = (args) => {
        // 判定の最初の呼び出し（PRの取得）を1回の判定の始まりとみなす
        if (args[0] === "pr" && args[1] === "view" && args.at(-1).includes("mergeStateStatus")) {
          evaluations += 1;
          deps.clock.time += 50_000; // 1回の判定に50秒かかる
        }
        return baseGh(args);
      };
      const flipAfterSleep = async (ms) => {
        await deps.clock.sleep(ms);
        // 待機のあとに判定すればREADYになる状況
        world.checks = [check("Lint", "pass"), check("Test", "pass")];
      };
      const code = await runCheckMergeReady(
        options({ wait: true, intervalSeconds: 20, timeoutMinutes: 1 }),
        { ...deps, gh: slowGh, sleep: flipAfterSleep, log: () => {} },
      );
      expect(code).toBe(EXIT_PENDING);
      expect(evaluations).toBe(1);
      // 残り10秒しかないので、間隔の20秒ではなく残り時間だけ待つ
      expect(deps.clock.sleeps).toEqual([10_000]);
    });

    it("既定の期限は60分", async () => {
      const world = makeWorld({ checks: [check("Lint", "pass")] });
      const deps = createDeps(world);
      const start = deps.clock.now();
      const code = await runCheckMergeReady(
        parseArguments(["--pr", "7", "--wait", "--handled", "h"]),
        {
          ...deps,
          log: () => {},
        },
      );
      expect(code).toBe(EXIT_PENDING);
      expect(deps.clock.now() - start).toBe(60 * 60_000);
    });

    it("--json と組み合わせても標準出力は最終結果のJSON1つだけ", async () => {
      const world = makeWorld({ checks: [check("Lint", "pass"), check("Test", "pending")] });
      const deps = createDeps(world);
      const out = capture();
      const flip = async (ms) => {
        await deps.clock.sleep(ms);
        world.checks = [check("Lint", "pass"), check("Test", "pass")];
      };
      const code = await runCheckMergeReady(options({ wait: true, json: true }), {
        ...deps,
        sleep: flip,
        log: out.log,
      });
      expect(code).toBe(EXIT_READY);
      expect(out.lines).toHaveLength(1);
      expect(JSON.parse(out.lines[0]).result).toBe("READY");
    });

    it("--after-merge と組み合わせてデプロイ完了を待つ", async () => {
      const world = makeWorld({
        pr: {
          ...makeWorld().pr,
          state: "MERGED",
          mergeCommit: { oid: MERGE_SHA },
        },
        workflowRuns: {
          "preview-deploy.yml": [{ status: "in_progress", conclusion: "", createdAt: "x" }],
        },
      });
      const deps = createDeps(world);
      const flip = async (ms) => {
        await deps.clock.sleep(ms);
        world.workflowRuns["preview-deploy.yml"] = [
          { status: "completed", conclusion: "success", createdAt: "y" },
        ];
      };
      const code = await runCheckMergeReady(options({ wait: true, afterMerge: true }), {
        ...deps,
        sleep: flip,
        log: () => {},
      });
      expect(code).toBe(EXIT_READY);
      expect(deps.clock.sleeps).toEqual([30_000]);
    });
  });
});

describe("GraphQLが使えない環境（REST）", () => {
  const thread = (id, { isResolved = false, isOutdated = false } = {}) => ({
    id,
    isResolved,
    isOutdated,
    path: "a.ts",
    line: 1,
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          author: { login: "coderabbitai" },
          body: "指摘",
          url: `https://github.com/o/r/pull/7#discussion_${id}`,
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-15T00:00:00Z",
        },
      ],
    },
  });
  const issueComment = {
    id: "IC_1",
    body: "指摘です",
    url: "https://github.com/o/r/pull/7#issuecomment-1",
    createdAt: "2026-12-15T00:00:00Z",
    updatedAt: "2026-12-15T00:01:00Z",
    author: { login: "coderabbitai" },
  };

  // threadの解決状態以外は、GraphQLとRESTで同じ判定になる
  const scenarios = {
    全て満たす: {},
    draft: { pr: { ...makeWorld().pr, isDraft: true } },
    conflict: { pr: { ...makeWorld().pr, mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" } },
    mergeable未確定: {
      pr: { ...makeWorld().pr, mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" },
    },
    必須checkの失敗: { checks: [check("Lint", "fail"), check("Test", "pass")] },
    必須checkのcancel: { checks: [check("Lint", "cancel"), check("Test", "pass")] },
    必須checkの実行中: { checks: [check("Lint", "pending"), check("Test", "pass")] },
    必須checkの未報告: { checks: [check("Lint", "pass")] },
    checkが無い: { noChecksReported: true },
    必須でないcheckの失敗: {
      checks: [check("Lint", "pass"), check("Test", "pass"), check("E2E", "fail")],
    },
    未対応の会話コメント: { comments: [issueComment] },
    最新HEADのCodexレビュー完了: {
      comments: [codexComment({ sha: HEAD, status: "completed" })],
      codex: true,
    },
    古いHEADのCodexレビューだけ: {
      comments: [codexComment({ sha: OLD_HEAD, status: "completed" })],
      codex: true,
    },
  };

  for (const [name, over] of Object.entries(scenarios)) {
    it(`判定がGraphQLと同じ: ${name}`, async () => {
      const { codex, ...worldOver } = over;
      const opts = options({ requireCodexReview: Boolean(codex) });
      const viaGraphql = await evaluateMergeReady(opts, createDeps(makeWorld(worldOver)));
      const restWorld = makeWorld({ ...worldOver, graphqlUnavailable: true });
      const viaRest = await evaluateMergeReady(opts, createDeps(restWorld));
      expect(viaGraphql.api).toBeUndefined();
      expect(viaRest.api).toBe("rest");
      expect(viaRest.result).toBe(viaGraphql.result);
      expect(viaRest.judgments).toEqual(viaGraphql.judgments);
      expect(viaRest.head).toBe(viaGraphql.head);
    });
  }

  const graphqlCallsOf = (calls) =>
    calls.filter(
      ([command, sub, ...rest]) =>
        (command === "api" && sub === "graphql") ||
        (command === "repo" && sub === "view") ||
        (command === "pr" && sub === "checks") ||
        (command === "pr" && sub === "view" && rest.at(-1) !== "number"),
    );

  it("403を受けたらRESTに切り替え、以降はGraphQL系の呼び出しをしない", async () => {
    const deps = createDeps(makeWorld({ graphqlUnavailable: true }));
    const report = await evaluateMergeReady(options(), deps);
    expect(report.result).toBe("READY");
    // 最初の gh repo view で403を受けたあとは、GraphQL系を呼ばない
    expect(graphqlCallsOf(deps.gh.calls)).toEqual([["repo", "view", "--json", "owner,name"]]);
  });

  it("--repo 指定で gh pr view が403のときも、そこからRESTに切り替える", async () => {
    const deps = createDeps(makeWorld({ graphqlUnavailable: true }));
    const report = await evaluateMergeReady(options({ repo: "o/r" }), deps);
    expect(report.result).toBe("READY");
    expect(graphqlCallsOf(deps.gh.calls)).toHaveLength(1);
    expect(graphqlCallsOf(deps.gh.calls)[0].slice(0, 2)).toEqual(["pr", "view"]);
  });

  it("--wait の周回でも、RESTに切り替えた後はGraphQLを試し直さない", async () => {
    const world = makeWorld({ graphqlUnavailable: true, checks: [check("Lint", "pass")] });
    const deps = createDeps(world);
    const flip = async (ms) => {
      await deps.clock.sleep(ms);
      world.checks = [check("Lint", "pass"), check("Test", "pass")];
    };
    const code = await runCheckMergeReady(options({ wait: true, repo: "o/r" }), {
      ...deps,
      sleep: flip,
      log: () => {},
    });
    expect(code).toBe(EXIT_READY);
    expect(deps.clock.sleeps).toHaveLength(1);
    // 2回の判定で、GraphQL系の呼び出しは最初の1回だけ
    expect(graphqlCallsOf(deps.gh.calls)).toHaveLength(1);
  });

  it("--wait の周回でも、最初に決めたリポジトリとPR番号を固定する", async () => {
    // gh repo view は通り（o/r を選ぶ）、PRの取得から403になる環境。origin は別のリポジトリ
    const world = makeWorld({ graphqlUnavailable: true, checks: [check("Lint", "pass")] });
    const deps = createDeps(world, {
      readRemotes: () => [{ name: "origin", url: "https://github.com/alice/r.git" }],
    });
    const baseGh = deps.gh;
    deps.gh = (args) =>
      args[0] === "repo" && args[1] === "view"
        ? ok({ owner: { login: "o" }, name: "r" })
        : baseGh(args);
    const flip = async (ms) => {
      await deps.clock.sleep(ms);
      world.checks = [check("Lint", "pass"), check("Test", "pass")];
    };
    const code = await runCheckMergeReady(options({ wait: true }), {
      ...deps,
      sleep: flip,
      log: () => {},
    });
    expect(code).toBe(EXIT_READY);
    expect(deps.clock.sleeps).toHaveLength(1);
    const restPaths = baseGh.calls.filter(([c, sub]) => c === "api" && sub !== "graphql");
    expect(restPaths.some(([, path]) => path.startsWith("repos/alice/"))).toBe(false);
    expect(
      restPaths.filter(([, path]) => path.startsWith("repos/o/r/pulls/7")).length,
    ).toBeGreaterThan(2);
  });

  it("--pr が無いときは、決めたリポジトリの中で現在のbranchのPRをRESTで探す", async () => {
    const world = makeWorld({ graphqlUnavailable: true });
    const deps = createDeps(world);
    const baseGh = deps.gh;
    const lookups = [];
    deps.gh = (args) => {
      if (args[0] === "api" && args[1].startsWith("repos/o/r/pulls?")) {
        lookups.push(args[1]);
        return ok([{ number: 7, state: "open" }]);
      }
      return baseGh(args);
    };
    const report = await evaluateMergeReady(options({ pr: undefined }), deps);
    expect(report.pr).toBe(7);
    expect(report.result).toBe("READY");
    expect(lookups[0]).toContain(`head=${encodeURIComponent("o:feature/x")}`);
    // ghのリポジトリ選択に頼る `gh pr view --json number` は使わない
    expect(baseGh.calls.some((args) => args[0] === "pr" && args.at(-1) === "number")).toBe(false);
  });

  it("--api rest はGraphQLを1度も呼ばない", async () => {
    const deps = createDeps(makeWorld());
    const report = await evaluateMergeReady(options({ api: "rest" }), deps);
    expect(report.result).toBe("READY");
    expect(report.api).toBe("rest");
    expect(
      deps.gh.calls.some(
        ([command, sub]) => (command === "api" && sub === "graphql") || command === "pr",
      ),
    ).toBe(false);
  });

  it("403以外の失敗ではRESTに切り替えず、エラーにする", async () => {
    const deps = createDeps(makeWorld());
    const baseGh = deps.gh;
    deps.gh = (args) =>
      args[0] === "pr" && args[1] === "view"
        ? fail("HTTP 502: Bad Gateway (https://api.github.com/graphql)")
        : baseGh(args);
    await expect(evaluateMergeReady(options(), deps)).rejects.toThrow(/502/);
  });

  it("inline commentがあれば、解決状態が分からないのでREADYにせず理由を出す", async () => {
    const world = makeWorld({ graphqlUnavailable: true, threads: [thread("t1")] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "review-threads").result).toBe("pending");
    expect(judgmentOf(report, "review-threads").reason).toContain("RESTでは解決状態を取れない");
    // 解決状態が分からないthreadは未対応findingに残る
    expect(judgmentOf(report, "findings").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("GitHub上で解決済みのthreadでも、RESTではREADYにしない", async () => {
    const world = makeWorld({
      graphqlUnavailable: true,
      threads: [thread("t1", { isResolved: true })],
    });
    const viaGraphql = await evaluateMergeReady(
      options(),
      createDeps({ ...world, graphqlUnavailable: false }),
    );
    expect(viaGraphql.result).toBe("READY");
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).not.toBe("READY");
  });

  it("判定中にHEADが変わったらRESTでもPENDING", async () => {
    const world = makeWorld({ graphqlUnavailable: true });
    world.prViews = [world.pr, { ...world.pr, headRefOid: NEW_HEAD }];
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "head-changed").result).toBe("pending");
    expect(report.result).toBe("PENDING");
  });

  it("--after-merge もマージ先のSHAでデプロイを判定できる", async () => {
    const world = makeWorld({
      graphqlUnavailable: true,
      pr: { ...makeWorld().pr, state: "MERGED", mergeCommit: { oid: MERGE_SHA } },
      workflowRuns: {
        "preview-deploy.yml": [{ status: "completed", conclusion: "success", createdAt: "x" }],
      },
    });
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options({ afterMerge: true }), deps);
    expect(report.result).toBe("READY");
    expect(judgmentOf(report, "pr-merged").reason).toContain(MERGE_SHA.slice(0, 7));
    expect(deps.gh.calls.runCommits).toEqual([MERGE_SHA]);
  });

  it("文字列出力の1行目にRESTで取得したことを出す", async () => {
    const out = [];
    await runCheckMergeReady(options(), {
      ...createDeps(makeWorld({ graphqlUnavailable: true })),
      log: (line) => out.push(line),
    });
    expect(out.join("\n").split("\n")[0]).toContain("api=rest");
  });
});

describe("ccr/review_threads でthreadの解決状態を取る（REST）", () => {
  const thread = (id) => ({
    id,
    isResolved: false,
    isOutdated: false,
    path: "a.ts",
    line: 1,
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          author: { login: "coderabbitai" },
          body: "指摘",
          url: `https://github.com/o/r/pull/7#discussion_${id}`,
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-15T00:00:00Z",
        },
      ],
    },
  });
  // restReviewComments のidは 1000 から、threadごとに1件ずつ振られる（返信なし）
  const ccrElement = (index, over = {}) => ({
    resolved: true,
    outdated: false,
    path: "a.ts",
    line: 1,
    comment_ids: [1000 + index],
    ...over,
  });
  const ccrCallsOf = (calls) =>
    calls.filter(([command, sub]) => command === "api" && String(sub).includes("/ccr/"));
  const graphqlCallsOf = (calls) =>
    calls.filter(
      ([command, sub, ...rest]) =>
        (command === "api" && sub === "graphql") ||
        (command === "repo" && sub === "view") ||
        (command === "pr" && sub === "checks") ||
        (command === "pr" && sub === "view" && rest.at(-1) !== "number"),
    );
  const forbidden = (message) => () => message;
  const withCcr = (over = {}) =>
    makeWorld({
      graphqlUnavailable: true,
      graphqlForbidden: forbidden(GRAPHQL_FORBIDDEN_CCR),
      threads: [thread("t1")],
      ccr: [ccrElement(0)],
      ...over,
    });

  it("案内つき403で、全threadが解決済みならthreadは未対応findingに残らずREADYになる", async () => {
    const deps = createDeps(withCcr());
    const report = await evaluateMergeReady(options(), deps);
    expect(judgmentOf(report, "review-threads").result).toBe("ok");
    expect(judgmentOf(report, "findings").result).toBe("ok");
    expect(report.result).toBe("READY");
    expect(report.api).toBe("rest");
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(1);
  });

  it("案内つき403でも、resolved: false のthreadは今までどおり未解決（blocked）", async () => {
    const world = withCcr({ ccr: [ccrElement(0, { resolved: false })] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "review-threads").result).toBe("blocked");
    expect(judgmentOf(report, "review-threads").reason).toContain("未解決のreview threadが1件");
    expect(judgmentOf(report, "findings").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("案内なし403では ccr を呼ばず、threadは不明のままでREADYにならない", async () => {
    const world = withCcr({ graphqlForbidden: undefined });
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options(), deps);
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(0);
    expect(judgmentOf(report, "review-threads").result).toBe("pending");
    expect(report.result).not.toBe("READY");
  });

  it("--api rest で強制しても、案内を見ていなければ ccr を呼ばない", async () => {
    const world = makeWorld({ threads: [thread("t1")], ccr: [ccrElement(0)] });
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options({ api: "rest" }), deps);
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(0);
    expect(judgmentOf(report, "review-threads").result).toBe("pending");
    expect(report.result).not.toBe("READY");
  });

  it("ccr が404なら、例外にせず不明のまま（READYにしない）", async () => {
    const deps = createDeps(withCcr({ ccr: undefined }));
    const report = await evaluateMergeReady(options(), deps);
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(1);
    expect(judgmentOf(report, "review-threads").result).toBe("pending");
    expect(report.result).not.toBe("READY");
  });

  const malformed = {
    配列でない: { resolved: true, comment_ids: [1000] },
    "resolved が文字列": [ccrElement(0, { resolved: "true" })],
    "comment_ids が無い": [ccrElement(0, { comment_ids: undefined })],
    "comment_ids が数値でない": [ccrElement(0, { comment_ids: ["1000"] })],
  };
  for (const [name, ccr] of Object.entries(malformed)) {
    it(`形が違う応答は使わず、不明のまま: ${name}`, async () => {
      const report = await evaluateMergeReady(options(), createDeps(withCcr({ ccr })));
      expect(judgmentOf(report, "review-threads").result).toBe("pending");
      expect(report.result).not.toBe("READY");
    });
  }

  it("ccr の応答に無いthreadだけが不明のまま残る（blockedではなくpending）", async () => {
    const world = withCcr({ threads: [thread("t1"), thread("t2")], ccr: [ccrElement(1)] });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "review-threads").result).toBe("pending");
    expect(judgmentOf(report, "review-threads").reason).toContain("1件");
    expect(report.result).not.toBe("READY");
  });

  it("ccr にだけある未解決のthread（REST取得の後に追加）があれば、READYにせずblockedにする", async () => {
    const world = withCcr({
      ccr: [ccrElement(0), ccrElement(5, { comment_ids: [5000], resolved: false })],
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "review-threads").result).toBe("blocked");
    expect(judgmentOf(report, "review-threads").reason).toContain("未解決のreview threadが1件");
    expect(judgmentOf(report, "findings").result).toBe("blocked");
    expect(report.result).toBe("BLOCKED");
  });

  it("ccr にだけある要素が解決済みなら、判定に影響しない（READY）", async () => {
    const world = withCcr({
      ccr: [ccrElement(0), ccrElement(5, { comment_ids: [5000], resolved: true })],
    });
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(judgmentOf(report, "review-threads").result).toBe("ok");
    expect(report.result).toBe("READY");
  });

  // GraphQL系のどの呼び出しで受けた案内でも、後のREST取得で使う
  const sources = {
    "gh repo view": (args) => args[0] === "repo" && args[1] === "view",
    "gh pr view": (args) => args[0] === "pr" && args[1] === "view",
    "gh pr checks": (args) => args[0] === "pr" && args[1] === "checks",
    "gh api graphql": (args) => args[0] === "api" && args[1] === "graphql",
  };
  for (const [name, matches] of Object.entries(sources)) {
    it(`${name} で受けた案内を、後のREST取得で使う`, async () => {
      const world = makeWorld({ threads: [thread("t1")], ccr: [ccrElement(0)] });
      const deps = createDeps(world, { execGraphql: undefined });
      const baseGh = deps.gh;
      deps.gh = (args) => (matches(args) ? fail(GRAPHQL_FORBIDDEN_CCR) : baseGh(args));
      const report = await evaluateMergeReady(options(), deps);
      expect(report.api).toBe("rest");
      expect(ccrCallsOf(baseGh.calls)).toHaveLength(1);
      expect(judgmentOf(report, "review-threads").result).toBe("ok");
      expect(report.result).toBe("READY");
    });
  }

  it("--wait の2周目でも ccr を使い、GraphQLを試し直さない", async () => {
    const world = withCcr({ checks: [check("Lint", "pass")] });
    const deps = createDeps(world);
    const flip = async (ms) => {
      await deps.clock.sleep(ms);
      world.checks = [check("Lint", "pass"), check("Test", "pass")];
    };
    const code = await runCheckMergeReady(options({ wait: true }), {
      ...deps,
      sleep: flip,
      log: () => {},
    });
    expect(code).toBe(EXIT_READY);
    expect(deps.clock.sleeps).toHaveLength(1);
    // 1周目は案内を受けた gh repo view だけがGraphQL系。2周目はGraphQLも gh repo view も呼ばない
    expect(graphqlCallsOf(deps.gh.calls)).toHaveLength(1);
    // 2周目は案内を受けていないが、1周目の案内を引き継いで ccr を使う
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(2);
  });

  it("GraphQLが使える環境では ccr を呼ばず、出力も変わらない", async () => {
    const world = makeWorld({
      threads: [{ ...thread("t1"), isResolved: true }],
      ccr: [ccrElement(0, { resolved: false })],
    });
    const deps = createDeps(world);
    const report = await evaluateMergeReady(options(), deps);
    expect(ccrCallsOf(deps.gh.calls)).toHaveLength(0);
    expect(report.result).toBe("READY");
    expect(report).not.toHaveProperty("api");
  });
});

describe("toPullRequestFromRest", () => {
  const pull = {
    number: 7,
    html_url: "https://github.com/o/r/pull/7",
    state: "open",
    merged: false,
    merged_at: null,
    draft: false,
    mergeable: true,
    mergeable_state: "clean",
    head: { sha: HEAD },
    base: { sha: BASE_SHA, ref: "preview" },
    merge_commit_sha: MERGE_SHA,
  };

  it("gh pr view と同じ値に写す", () => {
    expect(toPullRequestFromRest(pull)).toEqual({
      number: 7,
      url: "https://github.com/o/r/pull/7",
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      mergeStateStatus: "CLEAN",
      headRefOid: HEAD,
      baseRefOid: BASE_SHA,
      baseRefName: "preview",
      // open中の merge_commit_sha はテスト用マージcommitなので使わない
      mergeCommit: null,
    });
  });

  it("mergeable の false は CONFLICTING、null は UNKNOWN", () => {
    expect(toPullRequestFromRest({ ...pull, mergeable: false }).mergeable).toBe("CONFLICTING");
    expect(toPullRequestFromRest({ ...pull, mergeable: null }).mergeable).toBe("UNKNOWN");
    expect(toPullRequestFromRest({ ...pull, mergeable_state: null }).mergeStateStatus).toBe(
      "UNKNOWN",
    );
  });

  it("マージ済みは MERGED とマージcommit、閉じただけは CLOSED", () => {
    const merged = toPullRequestFromRest({
      ...pull,
      state: "closed",
      merged: true,
      merged_at: "2026-12-15T00:00:00Z",
    });
    expect(merged.state).toBe("MERGED");
    expect(merged.mergeCommit).toEqual({ oid: MERGE_SHA });
    const closed = toPullRequestFromRest({ ...pull, state: "closed" });
    expect(closed.state).toBe("CLOSED");
    expect(closed.mergeCommit).toBeNull();
  });
});

describe("toChecksFromRest（gh pr checks と同じ規則）", () => {
  const run = (name, conclusion, startedAt, suite = 1, status = "completed") => ({
    name,
    status,
    conclusion,
    started_at: startedAt,
    check_suite: { id: suite },
  });
  const workflowRuns = [
    { check_suite_id: 1, name: "PR update spec", event: "pull_request" },
    { check_suite_id: 2, name: "PR update spec", event: "pull_request" },
    { check_suite_id: 3, name: "CI", event: "pull_request" },
  ];

  it("同じ name・workflow・event のrunは、開始時刻が最新の1件だけ残す", () => {
    // 実PR #1925: 本文編集で Validate update spec が別のcheck suiteで2回走った
    const checks = toChecksFromRest({
      checkRuns: [
        run("Validate update spec", "failure", "2026-12-20T12:34:44Z", 1),
        run("Validate update spec", "success", "2026-12-20T12:42:49Z", 2),
      ],
      workflowRuns,
    });
    expect(checks).toEqual([
      {
        name: "Validate update spec",
        state: "SUCCESS",
        bucket: "pass",
        workflow: "PR update spec",
      },
    ]);
  });

  it("workflowが違えば同じ名前でも両方残す（失敗を隠さない）", () => {
    const checks = toChecksFromRest({
      checkRuns: [
        run("Lint", "failure", "2026-12-20T12:00:00Z", 3),
        run("Lint", "success", "2026-12-20T12:10:00Z", 1),
      ],
      workflowRuns,
    });
    expect(checks.map((c) => c.bucket).sort()).toEqual(["fail", "pass"]);
  });

  it("状態からbucketを決める（ghと同じく STARTUP_FAILURE・STALE は pending）", () => {
    const checks = toChecksFromRest({
      checkRuns: [
        run("a", "success", "2026-12-20T12:00:01Z", 10),
        run("b", "skipped", "2026-12-20T12:00:02Z", 10),
        run("c", "neutral", "2026-12-20T12:00:03Z", 10),
        run("d", "action_required", "2026-12-20T12:00:04Z", 10),
        run("e", "timed_out", "2026-12-20T12:00:05Z", 10),
        run("f", "cancelled", "2026-12-20T12:00:06Z", 10),
        run("g", "startup_failure", "2026-12-20T12:00:07Z", 10),
        run("h", "stale", "2026-12-20T12:00:08Z", 10),
        run("i", null, null, 10, "queued"),
        run("j", null, "2026-12-20T12:00:09Z", 10, "in_progress"),
      ],
    });
    const byName = Object.fromEntries(checks.map((c) => [c.name, `${c.state}:${c.bucket}`]));
    expect(byName).toEqual({
      a: "SUCCESS:pass",
      b: "SKIPPED:skipping",
      c: "NEUTRAL:skipping",
      d: "ACTION_REQUIRED:fail",
      e: "TIMED_OUT:fail",
      f: "CANCELLED:cancel",
      g: "STARTUP_FAILURE:pending",
      h: "STALE:pending",
      i: "QUEUED:pending",
      j: "IN_PROGRESS:pending",
    });
  });

  it("commit status は context を名前にする", () => {
    const checks = toChecksFromRest({
      statuses: [
        { context: "Vercel", state: "success" },
        { context: "deploy", state: "error" },
        { context: "slow", state: "pending" },
      ],
    });
    expect(checks).toEqual([
      { name: "Vercel", state: "SUCCESS", bucket: "pass", workflow: "" },
      { name: "deploy", state: "ERROR", bucket: "fail", workflow: "" },
      { name: "slow", state: "PENDING", bucket: "pending", workflow: "" },
    ]);
  });
});

describe("マージ前のイベント待機", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(over = {}) {
    const world = makeWorld({ checks: [check("Lint", "pass")] });
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: vi.fn(),
    });
    const signals = Object.assign(new EventEmitter(), { exit: vi.fn() });
    const deps = createDeps(world, {
      now: Date.now,
      sleep: undefined,
      log: vi.fn(),
      logError: vi.fn(),
      signals,
      spawnListener: vi.fn(() => child),
    });
    const finish = (bucket = "pass") => {
      world.checks = [check("Lint", "pass"), check("Test", bucket)];
    };
    const attach = () =>
      child.stderr.write(
        "Listening for events.\nChanges made before this point are not reported; read the current state now.\n",
      );
    const run = () =>
      runCheckMergeReady(options({ wait: true, json: true, timeoutMinutes: 3, ...over }), deps);
    return { child, deps, finish, attach, run, signals };
  }

  it("接続・再接続と通知で即時に再判定し、通知内容より最新のcheckを優先する", async () => {
    const { child, deps, finish, attach, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.spawnListener).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "event",
        "listen",
        "--follow",
        "--resource",
        "https://github.com/o/r/pull/7",
        "--event",
      ]),
      expect.anything(),
    );
    attach();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.logError).toHaveBeenCalledTimes(2);
    attach();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.logError).toHaveBeenCalledTimes(3);
    finish("fail");
    child.stdout.write('{"data":{"conclusion":"success"}}\n');
    expect(await result).toBe(EXIT_BLOCKED);
    expect(JSON.parse(deps.log.mock.calls[0][0]).result).toBe("BLOCKED");
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it("購読を作り直した接続でも次の通知を待たずに再判定する", async () => {
    const { child, deps, finish, attach, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    attach();
    await vi.advanceTimersByTimeAsync(0);
    finish();
    child.stderr.write("Listening for events on a new subscription.\n");
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.log).toHaveBeenCalledOnce();
    expect(await result).toBe(EXIT_READY);
  });

  it("判定中に届いた通知を次の待機まで保持する", async () => {
    const { child, deps, finish, attach, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.spawnListener).toHaveBeenCalledOnce();
    deps.logError.mockImplementationOnce(() => {
      finish();
      child.stdout.write("{}\n");
    });
    attach();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.log).toHaveBeenCalledOnce();
    expect(await result).toBe(EXIT_READY);
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it("無通知なら120秒で再判定し、期限では再判定せず終了する", async () => {
    const { child, deps, attach, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    attach();
    await vi.advanceTimersByTimeAsync(119999);
    expect(deps.logError).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(deps.logError).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60000);
    expect(await result).toBe(EXIT_PENDING);
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it.each(["error", "close"])("%s 後は理由を一度だけ出して指定間隔で待つ", async (kind) => {
    const { child, deps, attach, finish, run } = setup({ intervalSeconds: 7 });
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    if (kind === "error") child.emit("error", Object.assign(new Error(), { code: "ENOENT" }));
    else {
      attach();
      await vi.advanceTimersByTimeAsync(0);
    }
    child.emit("close", 8);
    await vi.advanceTimersByTimeAsync(7000);
    finish();
    await vi.advanceTimersByTimeAsync(6999);
    expect(deps.log).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe(EXIT_READY);
    expect(deps.spawnListener).toHaveBeenCalledOnce();
    expect(deps.logError.mock.calls.filter(([line]) => line.includes("gh event listen"))).toEqual([
      [expect.stringContaining(kind === "error" ? "ENOENT" : "8")],
    ]);
  });

  it("再取得直前に待ち受けが終了しても待機を延長しない", async () => {
    const { child, deps, attach, finish, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    attach();
    await vi.advanceTimersByTimeAsync(119000);
    child.emit("close", 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.log).toHaveBeenCalledOnce();
    expect(await result).toBe(EXIT_READY);
  });

  it("再判定が例外でも停止する", async () => {
    const { child, deps, attach, run } = setup();
    deps.readHandled = vi
      .fn()
      .mockReturnValueOnce(new Map())
      .mockImplementation(() => {
        throw new Error("read failed");
      });
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.spawnListener).toHaveBeenCalledOnce();
    attach();
    await expect(result).rejects.toThrow("read failed");
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it.each(["SIGINT", "SIGTERM"])("%s で子を停止する", async (signal) => {
    const { child, signals, run } = setup();
    const result = run();
    await vi.advanceTimersByTimeAsync(0);
    signals.emit(signal);
    expect(child.kill).toHaveBeenCalledOnce();
    expect(signals.exit).toHaveBeenCalledWith(signal === "SIGINT" ? 130 : 143);
    await vi.advanceTimersByTimeAsync(180000);
    await result;
    expect(signals.listenerCount(signal)).toBe(0);
  });
});
