import { describe, expect, it } from "vitest";

import {
  EXIT_BLOCKED,
  EXIT_PENDING,
  EXIT_READY,
  evaluateMergeReady,
  judgeCodexReview,
  parseArguments,
  parseCodexReviewStates,
  runCheckMergeReady,
} from "./check-merge-ready.mjs";

const HEAD = "a".repeat(40);
const OLD_HEAD = "b".repeat(40);
const MERGE_SHA = "c".repeat(40);
const BASE_SHA = "d".repeat(40);
const NEW_HEAD = "e".repeat(40);

/** `gh` 1回分の応答。 */
const ok = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
const fail = (stderr, status = 1) => ({ status, stdout: "", stderr });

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
    protectionContexts: null, // null は404（branch protection未設定）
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

function createGh(world) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    const [command, sub] = args;
    if (command === "repo" && sub === "view") return ok({ owner: { login: "o" }, name: "r" });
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
    execGraphql: createGraphql(world),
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

  it("変わらなければ判定を増やさない", async () => {
    const world = makeWorld();
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.judgments.some((j) => j.name === "head-changed")).toBe(false);
    expect(report.result).toBe("READY");
  });

  it("BLOCKEDの判定はHEADが変わっても隠さない", async () => {
    const world = makeWorld({ pr: { ...makeWorld().pr, isDraft: true } });
    world.prViews = [world.pr, { ...world.pr, headRefOid: NEW_HEAD }];
    const report = await evaluateMergeReady(options(), createDeps(world));
    expect(report.result).toBe("BLOCKED");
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
        if (args[0] === "repo") {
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
