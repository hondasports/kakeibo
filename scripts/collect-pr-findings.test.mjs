import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import {
  GraphqlUnavailableError,
  createGraphqlState,
  fetchConnectionPages,
  fetchPullRequestFindings,
  fetchRestPages,
  findPullRequestNumberRest,
  hasCcrReviewThreadsGuidance,
  isGraphqlUnavailable,
  parseArguments,
  parseHandledContent,
  parseGitRemoteConfig,
  parseRemoteRepository,
  resolveHead,
  resolvePullRequest,
  resolveRepository,
  restReviewVersion,
  selectRemoteRepository,
  runCollectPrFindings,
  stripInvisibleMarkup,
  toFindings,
  toRestReviewThreads,
} from "./collect-pr-findings.mjs";

function thread(overrides = {}) {
  return {
    id: "PRRT_t1",
    isResolved: false,
    isOutdated: false,
    path: "src/App.tsx",
    line: 42,
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          author: { login: "coderabbit" },
          body: "この null check は不要では?",
          url: "https://github.com/o/r/pull/1#c1",
          createdAt: "2026-01-02T00:00:00Z",
        },
      ],
    },
    ...overrides,
  };
}

describe("fetchConnectionPages", () => {
  function connectionPage(nodes, { hasNextPage = false, endCursor = null } = {}) {
    return {
      repository: {
        pullRequest: {
          number: 1,
          reviewThreads: { pageInfo: { hasNextPage, endCursor }, nodes },
        },
      },
    };
  }

  it("collects nodes across all pages so a 101st unresolved thread is found", () => {
    const page1 = Array.from({ length: 100 }, (_, i) =>
      thread({ id: `t_res_${i}`, isResolved: true }),
    );
    const page2 = [thread({ id: "t_unresolved_101" })];
    const pages = [
      connectionPage(page1, { hasNextPage: true, endCursor: "c1" }),
      connectionPage(page2),
    ];
    const calls = [];
    const { nodes } = fetchConnectionPages({
      query: "q",
      variables: { owner: "o", name: "r", number: 1 },
      select: (pr) => pr.reviewThreads,
      execGraphql: ({ variables }) => {
        calls.push(variables.after ?? null);
        return pages.shift();
      },
    });

    expect(nodes).toHaveLength(101);
    expect(calls).toEqual([null, "c1"]);
    const result = toFindings({ reviewThreads: nodes });
    expect(result.unresolvedThreadCount).toBe(1);
    expect(result.findings[0].id).toBe("t_unresolved_101");
  });

  it("throws when the PR is missing so partial collection never passes", () => {
    expect(() =>
      fetchConnectionPages({
        query: "q",
        variables: { owner: "o", name: "r", number: 999 },
        select: (pr) => pr.reviewThreads,
        execGraphql: () => ({ repository: { pullRequest: null } }),
      }),
    ).toThrow(/PR が見つかりません/);
  });
});

describe("toFindings", () => {
  it("uses the thread node id as the stable finding id with seq as display only", () => {
    const older = thread({
      id: "PRRT_old",
      comments: {
        nodes: [
          { author: { login: "devin" }, body: "a", url: "u1", createdAt: "2026-01-01T00:00:00Z" },
        ],
      },
    });
    const newer = thread({ id: "PRRT_new" });
    const result = toFindings({ reviewThreads: [newer, older] });

    expect(result.unresolvedThreadCount).toBe(2);
    expect(result.findings[0].id).toBe("PRRT_old");
    expect(result.findings[0].seq).toBe("f1");
    expect(result.findings[1].id).toBe("PRRT_new");
    expect(result.findings[1].seq).toBe("f2");
  });

  it("keeps a finding's id unchanged when another thread becomes resolved", () => {
    const before = toFindings({
      reviewThreads: [thread({ id: "PRRT_a" }), thread({ id: "PRRT_b" })],
    });
    const bIdBefore = before.findings.find((f) => f.id === "PRRT_b").id;

    const after = toFindings({
      reviewThreads: [thread({ id: "PRRT_a", isResolved: true }), thread({ id: "PRRT_b" })],
    });
    const bFinding = after.findings.find((f) => f.id === "PRRT_b");

    expect(bFinding.id).toBe(bIdBefore);
    expect(after.unresolvedThreadCount).toBe(1);
    expect(after.resolvedThreadCount).toBe(1);
  });

  it("counts resolved and outdated threads separately", () => {
    const result = toFindings({
      reviewThreads: [
        thread({ id: "t1", isResolved: true }),
        thread({ id: "t2", isOutdated: true }),
        thread({ id: "t3" }),
      ],
    });

    expect(result.resolvedThreadCount).toBe(1);
    expect(result.outdatedThreadCount).toBe(1);
    expect(result.unresolvedThreadCount).toBe(2);
    expect(result.findings.map((f) => f.id)).toEqual(["t2", "t3"]);
  });

  it("flags threads whose comments were truncated by the page size", () => {
    const truncated = thread({
      id: "t1",
      comments: { pageInfo: { hasNextPage: true }, nodes: [] },
    });
    const result = toFindings({ reviewThreads: [truncated, thread({ id: "t2" })] });

    expect(result.truncatedCommentThreads).toBe(1);
    expect(result.findings[0].commentsTruncated).toBe(true);
    expect(result.findings[1].commentsTruncated).toBe(false);
  });

  it("collects non-empty review bodies in all states, including APPROVED", () => {
    const result = toFindings({
      reviews: [
        {
          id: "PRR_1",
          state: "CHANGES_REQUESTED",
          body: "修正してください",
          url: "u1",
          submittedAt: "2026-01-03T00:00:00Z",
          author: { login: "human" },
        },
        {
          id: "PRR_2",
          state: "COMMENTED",
          body: "補足です",
          url: "u2",
          submittedAt: "2026-01-04T00:00:00Z",
          author: { login: "bot" },
        },
        {
          id: "PRR_3",
          state: "APPROVED",
          body: "LGTM",
          url: "u3",
          submittedAt: "2026-01-05T00:00:00Z",
          author: { login: "h" },
        },
        {
          id: "PRR_4",
          state: "APPROVED",
          body: "承認します。この誤字は直してください",
          url: "u4",
          submittedAt: "2026-01-06T00:00:00Z",
          author: { login: "h" },
        },
        { id: "PRR_5", state: "COMMENTED", body: "", url: "u5", author: { login: "h" } },
      ],
    });

    expect(result.reviewFindingCount).toBe(4);
    const reviewFindings = result.findings.filter((f) => f.kind === "review");
    expect(reviewFindings.map((f) => f.id)).toEqual(["PRR_1", "PRR_2", "PRR_3", "PRR_4"]);
    const approved = reviewFindings.filter((f) => f.state === "APPROVED");
    expect(approved).toHaveLength(2);
    // APPROVED+LGTM is collected as a candidate; whether it needs action is a
    // managed-finding decision recorded via the handled list, not a filter here.
    expect(approved.find((f) => f.id === "PRR_3").body).toBe("LGTM");
  });

  it("includes PR issue comments as findings", () => {
    const result = toFindings({
      comments: [
        {
          id: "IC_1",
          body: "会話コメントの指摘",
          url: "u",
          createdAt: "2026-01-05T00:00:00Z",
          author: { login: "human" },
        },
      ],
    });

    expect(result.issueCommentCount).toBe(1);
    expect(result.findings[0].kind).toBe("issue_comment");
    expect(result.findings[0].id).toBe("IC_1");
  });

  it("declares the collection scope and page completeness in the output", () => {
    const result = toFindings({});
    expect(result.scope).toContain("review threads");
    expect(result.scope).toContain("review bodies");
    expect(result.scope).toContain("issue comments");
    expect(result.pagesComplete).toBe(true);
    expect(result.unhandledCount).toBe(0);
    expect(result.findings).toEqual([]);
  });

  it("handles threads without comments", () => {
    const result = toFindings({
      reviewThreads: [thread({ id: "t1", comments: { nodes: [] } })],
    });
    expect(result.findings[0]).toMatchObject({ id: "t1", author: null, body: "", commentCount: 0 });
  });

  it("truncates long bodies and flags them with the URL for the full text", () => {
    const longBody = "x".repeat(2000);
    const result = toFindings({
      reviewThreads: [
        thread({
          id: "t1",
          comments: {
            nodes: [
              {
                author: { login: "a" },
                body: longBody,
                url: "u",
                createdAt: "2026-01-01T00:00:00Z",
              },
            ],
          },
        }),
      ],
    });
    expect(result.findings[0].body).toHaveLength(1000);
    expect(result.findings[0].bodyTruncated).toBe(true);
    expect(result.findings[0].url).toBe("u");
  });

  it("keeps thread replies visible instead of dropping everything after the first comment", () => {
    const result = toFindings({
      reviewThreads: [
        thread({
          id: "t1",
          comments: {
            pageInfo: { hasNextPage: false },
            nodes: [
              {
                author: { login: "bot" },
                body: "指摘1",
                url: "u1",
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
              },
              {
                author: { login: "devin" },
                body: "修正しましたが、こちらは未対応です",
                url: "u2",
                createdAt: "2026-01-01T01:00:00Z",
                updatedAt: "2026-01-01T01:00:00Z",
              },
            ],
          },
        }),
      ],
    });

    expect(result.findings[0].replies).toHaveLength(1);
    expect(result.findings[0].replies[0].body).toContain("未対応");
    expect(result.findings[0].replies[0].url).toBe("u2");
  });

  it("counts only unhandled candidates so a PR with notifications can still converge", () => {
    const input = {
      reviews: [
        {
          id: "PRR_1",
          state: "CHANGES_REQUESTED",
          body: "修正してください",
          url: "u1",
          submittedAt: "2026-01-03T00:00:00Z",
          updatedAt: "2026-01-03T00:00:00Z",
          author: { login: "h" },
        },
      ],
      comments: [
        {
          id: "IC_vercel",
          body: "preview deployed",
          url: "u2",
          createdAt: "2026-01-04T00:00:00Z",
          updatedAt: "2026-01-04T00:00:00Z",
          author: { login: "vercel" },
        },
      ],
    };
    const everything = toFindings(input);
    expect(everything.unhandledCount).toBe(2);

    const handled = parseHandledContent(
      "PRR_1 2026-01-03T00:00:00Z\nIC_vercel 2026-01-04T00:00:00Z\n",
    );
    const converged = toFindings({ ...input, handled });
    expect(converged.unhandledCount).toBe(0);
    expect(converged.findings).toHaveLength(2);
  });

  it("resurfaces a handled finding when its body was edited after the recorded updatedAt", () => {
    const input = {
      comments: [
        {
          id: "IC_1",
          body: "edited comment",
          url: "u",
          createdAt: "2026-01-05T00:00:00Z",
          updatedAt: "2026-01-06T09:00:00Z",
          author: { login: "h" },
        },
      ],
    };
    const handled = parseHandledContent("IC_1 2026-01-05T00:00:00Z\n");
    const result = toFindings({ ...input, handled });

    expect(result.unhandledCount).toBe(1);
    expect(result.unhandled[0].id).toBe("IC_1");
  });

  it("rejects an id-only handled record since it could never expire", () => {
    expect(() => parseHandledContent("IC_1\n")).toThrow(/updatedAt/);
  });

  it("keeps a candidate unhandled when its own updatedAt is missing", () => {
    const input = {
      comments: [
        {
          id: "IC_1",
          body: "comment without updatedAt",
          url: "u",
          createdAt: "2026-01-05T00:00:00Z",
          author: { login: "h" },
        },
      ],
    };
    const handled = parseHandledContent("IC_1 2026-01-05T00:00:00Z\n");
    expect(toFindings({ ...input, handled }).unhandledCount).toBe(1);
  });

  it("always counts unresolved threads as unhandled even with a handled record", () => {
    // A reply added or edited later does not change the first comment's
    // updatedAt, so only GitHub's resolve state can mark a thread handled.
    const input = {
      reviewThreads: [
        thread({
          id: "PRRT_t1",
          comments: {
            pageInfo: { hasNextPage: false },
            nodes: [
              {
                author: { login: "bot" },
                body: "指摘",
                url: "u1",
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
              },
              {
                author: { login: "human" },
                body: "修正では直っていません",
                url: "u2",
                createdAt: "2026-01-01T01:00:00Z",
                updatedAt: "2026-01-01T01:00:00Z",
              },
            ],
          },
        }),
      ],
    };
    const handled = parseHandledContent("PRRT_t1 2026-01-01T00:00:00Z\n");
    const result = toFindings({ ...input, handled });

    expect(result.unhandledCount).toBe(1);
    expect(result.unhandled[0].id).toBe("PRRT_t1");
  });

  it("skips a bare '--' forwarded by pnpm run", () => {
    const parsed = parseArguments(["--", "--pr", "123"]);
    expect(parsed.pr).toBe("123");
  });
});

describe("stripInvisibleMarkup", () => {
  it("keeps repeated unmatched openers without exhausting a regexp backtrack budget", () => {
    const moduleUrl = pathToFileURL(`${process.cwd()}/scripts/collect-pr-findings.mjs`).href;
    const output = execFileSync(
      process.execPath,
      [
        "--regexp-interpret-all",
        "--enable-experimental-regexp-engine-on-excessive-backtracks",
        "--regexp-backtracks-before-fallback=1000",
        "--trace-experimental-regexp-engine",
        "--input-type=module",
        "--eval",
        `
          const { stripInvisibleMarkup } = await import(${JSON.stringify(moduleUrl)});
          const input = "<!--".repeat(4096);
          console.log("SCAN_START");
          const result = stripInvisibleMarkup(input);
          console.log(JSON.stringify({ unchanged: result.body === input, strippedChars: result.strippedChars }));
          console.log("SCAN_END");
        `,
      ],
      { encoding: "utf8" },
    );
    const processingOutput = output.split("SCAN_START\n")[1]?.split("\nSCAN_END")[0];
    expect(processingOutput).toBe(JSON.stringify({ unchanged: true, strippedChars: 0 }));
  });

  it.each([
    ["a<!-- one -->b<!-- two\nlines -->c<!-- three -->d", "abcd"],
    ["<!-- first --><!-- second -->tail", "tail"],
    ["head<!-- outer <!-- inner -->tail", "headtail"],
    ["head<!-- removed -->tail<!-- unfinished <!--", "headtail<!-- unfinished <!--"],
    ["head<!--<!--<!--", "head<!--<!--<!--"],
    ["head<!-->tail", "head<!-->tail"],
    ["head<!--->tail", "head<!--->tail"],
    ["head<!-- -->tail -->", "headtail -->"],
  ])("preserves comment removal semantics for %j", (input, expected) => {
    expect(stripInvisibleMarkup(input)).toEqual({
      body: expected,
      strippedChars: input.length - expected.length,
    });
  });

  it("handles large text with many complete comments followed by unmatched openers", () => {
    const visible = "本文🙂".repeat(25000);
    const hidden = "<!-- hidden -->".repeat(25000);
    const unmatched = "<!--".repeat(25000);
    const input = `${visible}${hidden}tail${unmatched}`;
    expect(stripInvisibleMarkup(input)).toEqual({
      body: `${visible}tail${unmatched}`,
      strippedChars: hidden.length,
    });
  });

  it("preserves mixed markup summaries and finding metadata across every body source", () => {
    const fence = "```html\n<!-- shown in fence -->\n[x]: /visible\n```";
    const hidden = "<!-- hidden -->".repeat(4096);
    const unmatched = "<!--".repeat(4096);
    const body = `本文${hidden}\n${fence}\n\`<!-- inline -->\`\n[ref]: /hidden\n${unmatched}`;
    const normalized = `本文\n${fence}\n\`<!-- inline -->\`\n${unmatched}`;
    const updatedAt = "2026-01-05T00:00:00Z";
    const comment = { body, url: "u", createdAt: updatedAt, updatedAt };
    const result = toFindings({
      reviewThreads: [thread({ comments: { nodes: [comment, comment] } })],
      reviews: [{ ...comment, id: "PRR_mixed", state: "COMMENTED", submittedAt: updatedAt }],
      comments: [{ ...comment, id: "IC_mixed" }],
      handled: parseHandledContent(`PRR_mixed ${updatedAt}\nIC_mixed ${updatedAt}`),
    });

    expect(result).toMatchObject({
      pagesComplete: true,
      unresolvedThreadCount: 1,
      reviewFindingCount: 1,
      issueCommentCount: 1,
      unhandledCount: 1,
      unhandled: [{ kind: "review_thread", id: "PRRT_t1" }],
    });
    expect(result.findings.map((finding) => finding.id)).toEqual([
      "PRRT_t1",
      "PRR_mixed",
      "IC_mixed",
    ]);
    const reply = result.findings[0].replies[0];
    for (const summary of [...result.findings, reply]) {
      expect(summary).toMatchObject({
        body: normalized.slice(0, 1000),
        bodyTruncated: true,
        strippedChars: body.length - normalized.length,
        updatedAt,
      });
      expect(summary.bodyInvisibleOnly).toBeUndefined();
    }
  });

  it("removes single-line and multi-line HTML comments", () => {
    const { body } = stripInvisibleMarkup(
      "本文A<!-- hidden -->\n<!-- multi\nline\ncomment -->\n本文B",
    );
    expect(body).toBe("本文A\n\n本文B");
  });

  it("removes whole-line link reference definitions including vercel's [vc]: lines", () => {
    const { body } = stripInvisibleMarkup(
      "deployed\n[vc]: #aGVsbG8gd29ybGQ=\n[1]: https://example.com/x\nnext",
    );
    expect(body).toBe("deployed\nnext");
  });

  it("does not remove inline links or lines that merely start with a bracket", () => {
    const input = "[link](https://example.com) は残す\n[partial]: trailing は残す";
    const { body } = stripInvisibleMarkup(input);
    expect(body).toBe(input);
  });

  it("strips definitions with titles or angle destinations and ≤3-space indent", () => {
    const input = '[a]: /u "title"\n[b]: <b c>\n   [c]: /x\nkept';
    const { body } = stripInvisibleMarkup(input);
    expect(body).toBe("kept");
  });

  it("keeps [label]: lines whose trailing text is not a quoted title", () => {
    // `[todo]: fix the thing` is not a CommonMark link definition — the
    // trailing words cannot be a title — so GitHub renders it as text.
    const { body } = stripInvisibleMarkup("[todo]: fix the thing");
    expect(body).toBe("[todo]: fix the thing");
  });

  it("keeps lines whose destination is not a valid definition", () => {
    // Unbalanced parens, a bare `<` opener, or a paren title containing a
    // bare `(` all make the line plain text on GitHub.
    for (const line of ["[a]: /u(rl", "[a]: <x", "[a]: /u (a(b)", "[a]: /u extra"]) {
      expect(stripInvisibleMarkup(line).body).toBe(line);
    }
  });

  it("still strips definitions with balanced-paren destinations", () => {
    const input = "[a]: /wiki/foo_(bar)\n[b]: /u (a\\(b)\nkept";
    expect(stripInvisibleMarkup(input).body).toBe("kept");
  });

  it("collapses runs of 3+ blank lines down to 2", () => {
    const { body } = stripInvisibleMarkup("a\n\n\n\n\n\nb");
    expect(body).toBe("a\n\n\nb");
  });

  it("keeps fenced code blocks verbatim including <!-- --> inside them", () => {
    const fence = "```\n<!-- visible in code -->\n[x]: #y\n```";
    const { body } = stripInvisibleMarkup(`head\n${fence}\ntail <!-- gone -->`);
    expect(body).toBe(`head\n${fence}\ntail `);
  });

  it("keeps inline code verbatim including <!-- --> inside it", () => {
    const { body } = stripInvisibleMarkup("見て `<!-- shown -->` ね <!-- gone -->");
    expect(body).toBe("見て `<!-- shown -->` ね ");
  });

  it("keeps a fence left open at EOF verbatim — GitHub renders it as code", () => {
    const input = "text\n```\n<!-- still code -->\n[x]: #y\nmore";
    const { body } = stripInvisibleMarkup(input);
    expect(body).toBe(input);
  });

  it("restores inline code containing $-substitution sequences verbatim", () => {
    const input = "a `$&` b\na `$'` z\na `$$` c";
    const { body } = stripInvisibleMarkup(input);
    expect(body).toBe(input);
  });

  it("does not re-pair backtick runs nested inside a consumed code span", () => {
    const { body } = stripInvisibleMarkup("`` `x` ``");
    expect(body).toBe("`` `x` ``");
  });

  it("keeps <details> blocks untouched", () => {
    const details = "<details>\n<summary>指摘</summary>\nbody\n</details>";
    const { body } = stripInvisibleMarkup(`a\n${details}\nb`);
    expect(body).toBe(`a\n${details}\nb`);
  });

  it("reports how many characters were removed", () => {
    const input = "x<!-- removed -->";
    const { strippedChars } = stripInvisibleMarkup(input);
    expect(strippedChars).toBe(input.length - "x".length);
    expect(stripInvisibleMarkup("plain").strippedChars).toBe(0);
  });

  it("judges bodyTruncated on the normalized body, not the original", () => {
    const padding = "<!-- " + "x".repeat(900) + " -->";
    const visible = "y".repeat(900);
    const result = toFindings({
      comments: [
        {
          id: "IC_1",
          body: `${visible}\n${padding}`,
          url: "u",
          createdAt: "2026-01-05T00:00:00Z",
          author: { login: "h" },
        },
      ],
    });
    const finding = result.findings[0];
    // original is >1000 chars, normalized is <1000 → no truncation
    expect(finding.bodyTruncated).toBe(false);
    expect(finding.body).toHaveLength(visible.length + 1);
    expect(finding.body).toContain(visible);
    expect(finding.strippedChars).toBeGreaterThan(0);
  });

  it("keeps a review whose body normalizes to empty, marked bodyInvisibleOnly", () => {
    const result = toFindings({
      reviews: [
        {
          id: "PRR_inv",
          state: "COMMENTED",
          body: "<!-- only hidden content -->",
          url: "u",
          submittedAt: "2026-01-05T00:00:00Z",
          author: { login: "bot" },
        },
      ],
    });

    expect(result.reviewFindingCount).toBe(1);
    const finding = result.findings[0];
    expect(finding.body).toBe("");
    expect(finding.bodyInvisibleOnly).toBe(true);
    expect(finding.strippedChars).toBeGreaterThan(0);
  });

  it("does not flag an absent comment body as bodyInvisibleOnly", () => {
    const result = toFindings({
      comments: [{ id: "IC_e", body: null, url: "u", author: { login: "h" } }],
    });
    const finding = result.findings[0];
    expect(finding.body).toBe("");
    expect(finding.bodyInvisibleOnly).toBeUndefined();
    expect(finding.strippedChars).toBeUndefined();
  });

  it("still drops reviews whose ORIGINAL body is empty", () => {
    const result = toFindings({
      reviews: [
        { id: "PRR_e1", state: "COMMENTED", body: "", url: "u", author: { login: "h" } },
        { id: "PRR_e2", state: "COMMENTED", body: "  \n ", url: "u", author: { login: "h" } },
      ],
    });
    expect(result.reviewFindingCount).toBe(0);
  });

  it("does not change ids, updatedAt, counts, or handled matching", () => {
    const input = {
      reviews: [
        {
          id: "PRR_1",
          state: "COMMENTED",
          body: "本文 <!-- hidden -->",
          url: "u1",
          submittedAt: "2026-01-03T00:00:00Z",
          updatedAt: "2026-01-03T01:00:00Z",
          author: { login: "h" },
        },
      ],
      comments: [
        {
          id: "IC_1",
          body: "comment\n[vc]: #abc",
          url: "u2",
          createdAt: "2026-01-04T00:00:00Z",
          updatedAt: "2026-01-04T02:00:00Z",
          author: { login: "vercel" },
        },
      ],
    };
    const everything = toFindings(input);
    expect(everything.unhandledCount).toBe(2);
    expect(everything.findings.map((f) => f.id)).toEqual(["PRR_1", "IC_1"]);
    expect(everything.findings.find((f) => f.id === "IC_1").updatedAt).toBe("2026-01-04T02:00:00Z");

    const handled = parseHandledContent("PRR_1 2026-01-03T01:00:00Z\nIC_1 2026-01-04T02:00:00Z\n");
    const converged = toFindings({ ...input, handled });
    expect(converged.unhandledCount).toBe(0);
    expect(converged.findings).toHaveLength(2);
  });
});

// ---------------------------------------------------------------- GraphQLが使えない環境（#1924）

// Claude Codeのクラウドセッションで実際に返った応答
const GRAPHQL_FORBIDDEN =
  "HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API (gh api repos/{owner}/{repo}/...)";

// 案内あり: クラウドセッションで実際に返った応答（#1931 のIssueコメントの引用。後半は略）
const GRAPHQL_FORBIDDEN_CCR =
  "HTTP 403: GitHub GraphQL is not available from Claude Code sessions. For review threads, auto-merge, and draft/ready-for-review use the CCR routes on api.github.com: GET /repos/{owner}/{repo}/pulls/{n}/ccr/review_threads, POST /repos/{owner}/{repo}/pulls/{n}/ccr/comments/{comment_id}/resolve (or /unresolve), ...";

/**
 * REST応答の代役。値の形は実PR #1851 の pulls/{n}/comments・reviews・issues/{n}/comments に合わせた。
 * `ccr` は ccr/review_threads の応答（省略すると、ローカルと同じ404）。
 */
function restWorld({ reviewComments = [], reviews = [], issueComments = [], ccr } = {}) {
  const calls = [];
  const restGet = (pathname) => {
    calls.push(pathname);
    const [route] = pathname.split("?");
    if (route === "repos/o/r/pulls/1")
      return { number: 1, html_url: "https://github.com/o/r/pull/1", title: "t" };
    if (route === "repos/o/r/pulls/1/comments") return reviewComments;
    if (route === "repos/o/r/pulls/1/reviews") return reviews;
    if (route === "repos/o/r/issues/1/comments") return issueComments;
    if (route === "repos/o/r/pulls/1/ccr/review_threads") {
      if (ccr === undefined) throw new Error("gh: Not Found (HTTP 404)");
      return ccr;
    }
    throw new Error(`想定外のREST呼び出し: ${pathname}`);
  };
  restGet.calls = calls;
  return restGet;
}

const botUser = { login: "coderabbitai[bot]", type: "Bot" };
const humanUser = { login: "hondasports", type: "User" };

function reviewComment(overrides = {}) {
  return {
    id: 10,
    node_id: "PRRC_10",
    in_reply_to_id: undefined,
    path: "src/App.tsx",
    line: 42,
    body: "指摘",
    html_url: "https://github.com/o/r/pull/1#discussion_r10",
    created_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    user: botUser,
    ...overrides,
  };
}

describe("isGraphqlUnavailable", () => {
  it("クラウドセッションの403を見分け、ほかの失敗は見分けない", () => {
    expect(isGraphqlUnavailable(GRAPHQL_FORBIDDEN)).toBe(true);
    expect(isGraphqlUnavailable("HTTP 502: Bad Gateway")).toBe(false);
    expect(isGraphqlUnavailable("Could not resolve to a PullRequest")).toBe(false);
  });
});

describe("parseRemoteRepository", () => {
  it("https・ssh・プロキシ経由のURLから owner/name を取る", () => {
    for (const url of [
      "https://github.com/hondasports/kakeibo.git",
      "https://github.com/hondasports/kakeibo",
      "git@github.com:hondasports/kakeibo.git",
      "ssh://git@github.com/hondasports/kakeibo.git",
      "http://local_proxy@127.0.0.1:12345/git/hondasports/kakeibo",
      "https://github.com/hondasports/kakeibo/\n",
    ]) {
      expect(parseRemoteRepository(url)).toEqual({ owner: "hondasports", name: "kakeibo" });
    }
  });

  it("owner/name が読めないURLは null", () => {
    expect(parseRemoteRepository("")).toBeNull();
    expect(parseRemoteRepository("kakeibo")).toBeNull();
    expect(parseRemoteRepository("git@github.com:kakeibo.git")).toBeNull();
  });
});

describe("resolveRepository", () => {
  const unavailable = () => {
    throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
  };
  const readRemotes = () => [{ name: "origin", url: "git@github.com:o/r.git" }];

  it("--repo を最優先する", () => {
    expect(resolveRepository({ repo: "a/b", readRemotes, viewRepository: unavailable })).toEqual({
      owner: "a",
      name: "b",
      resolvedBy: "arg",
    });
  });

  it("GraphQLが使えるときは今までどおり gh repo view の選択を使う", () => {
    const viewRepository = () => ({ owner: "upstream", name: "r" });
    expect(resolveRepository({ readRemotes, viewRepository })).toEqual({
      owner: "upstream",
      name: "r",
      resolvedBy: "gh",
    });
  });

  it("gh repo view が403なら git remote から取る。api: rest なら gh repo view を呼ばない", () => {
    expect(resolveRepository({ readRemotes, viewRepository: unavailable })).toEqual({
      owner: "o",
      name: "r",
      resolvedBy: "remote",
    });
    let views = 0;
    const counting = () => {
      views += 1;
      return { owner: "x", name: "y" };
    };
    expect(resolveRepository({ api: "rest", readRemotes, viewRepository: counting })).toEqual({
      owner: "o",
      name: "r",
      resolvedBy: "remote",
    });
    expect(views).toBe(0);
  });

  it("403以外の gh repo view の失敗は origin に逃がさない", () => {
    const broken = () => {
      throw new Error("HTTP 502");
    };
    expect(() => resolveRepository({ readRemotes, viewRepository: broken })).toThrow(/502/);
  });

  it("git remote から決められなければ --repo を促すエラー", () => {
    const noRemote = () => {
      throw Object.assign(new Error("x"), { stderr: "error: No such remote 'origin'" });
    };
    expect(() => resolveRepository({ readRemotes: noRemote, viewRepository: unavailable })).toThrow(
      /--repo/,
    );
    expect(() =>
      resolveRepository({
        readRemotes: () => [{ name: "origin", url: "kakeibo" }],
        viewRepository: unavailable,
      }),
    ).toThrow(/--repo/);
  });
});

describe("resolvePullRequest・findPullRequestNumberRest", () => {
  const lookup = (pulls) => {
    const calls = [];
    const restGet = (pathname) => {
      calls.push(pathname);
      return pulls;
    };
    restGet.calls = calls;
    return restGet;
  };

  it("--pr があればそれを使う", () => {
    expect(resolvePullRequest({ pr: "12", repository: { owner: "o", name: "r" } })).toBe(12);
  });

  it("origin・--repo で決めたリポジトリでは、その中で現在のbranchのPRを探す", () => {
    const restGet = lookup([{ number: 7, state: "open" }]);
    const number = resolvePullRequest({
      repository: { owner: "o", name: "r", resolvedBy: "remote" },
      restGet,
      readHead: () => ({ owner: "o", branch: "fix/a" }),
    });
    expect(number).toBe(7);
    expect(restGet.calls[0]).toBe(
      `repos/o/r/pulls?state=all&head=${encodeURIComponent("o:fix/a")}&per_page=100&page=1`,
    );
  });

  it("openが1件ならそれ、openが無ければ1件だけのPR（マージ後）、それ以外は --pr を求める", () => {
    const find = (pulls) =>
      findPullRequestNumberRest({
        owner: "o",
        name: "r",
        head: { branch: "b" },
        restGet: lookup(pulls),
      });
    expect(
      find([
        { number: 3, state: "closed" },
        { number: 5, state: "open" },
      ]),
    ).toBe(5);
    expect(find([{ number: 3, state: "closed" }])).toBe(3);
    expect(() => find([])).toThrow(/--pr/);
    expect(() =>
      find([
        { number: 3, state: "closed" },
        { number: 4, state: "closed" },
      ]),
    ).toThrow(/複数/);
    expect(() =>
      findPullRequestNumberRest({
        owner: "o",
        name: "r",
        head: { branch: "" },
        restGet: lookup([]),
      }),
    ).toThrow(/--pr/);
  });
});

describe("fetchRestPages", () => {
  /** ページ番号に応じて list を100件ずつ返す。list は呼び出しのたびに差し替えられる。 */
  function pagedGet(lists) {
    const calls = [];
    let pass = 0;
    const restGet = (pathname) => {
      calls.push(pathname);
      const page = Number(new URL(`https://x/${pathname}`).searchParams.get("page"));
      if (page === 1 && calls.length > 1) pass += 1;
      const list = lists[Math.min(pass, lists.length - 1)];
      return list.slice((page - 1) * 100, page * 100);
    };
    restGet.calls = calls;
    return restGet;
  }
  const items = (from, to) => Array.from({ length: to - from }, (_, i) => ({ id: from + i }));

  it("1ページで終われば取り直さない", () => {
    const restGet = pagedGet([items(0, 3)]);
    expect(fetchRestPages(restGet, "repos/o/r/pulls/1/comments")).toHaveLength(3);
    expect(restGet.calls).toEqual(["repos/o/r/pulls/1/comments?per_page=100&page=1"]);
  });

  it("100件ちょうどのページの次も取り、2ページ以上なら全件を取り直して一致を確かめる", () => {
    const restGet = pagedGet([items(0, 101)]);
    expect(fetchRestPages(restGet, "repos/o/r/pulls/1/comments")).toHaveLength(101);
    expect(restGet.calls).toEqual([
      "repos/o/r/pulls/1/comments?per_page=100&page=1",
      "repos/o/r/pulls/1/comments?per_page=100&page=2",
      "repos/o/r/pulls/1/comments?per_page=100&page=1",
      "repos/o/r/pulls/1/comments?per_page=100&page=2",
    ]);
  });

  it("取得中に項目が消えてページ境界の項目を読み落としても、取り直して全件を返す", () => {
    // 1回目: page1 を取った後に id:0 が消え、id:100 が page1 へずれて読み落とす
    const full = items(0, 102);
    const afterDelete = full.slice(1);
    const calls = [];
    const restGet = (pathname) => {
      calls.push(pathname);
      const page = Number(new URL(`https://x/${pathname}`).searchParams.get("page"));
      const list = calls.length === 1 ? full : afterDelete;
      return list.slice((page - 1) * 100, page * 100);
    };
    const result = fetchRestPages(restGet, "p");
    expect(result.map((item) => item.id)).toEqual(afterDelete.map((item) => item.id));
    expect(result.some((item) => item.id === 100)).toBe(true);
  });

  it("取得のたびに一覧が変わり続けたら、不完全な結果を返さず例外にする", () => {
    let version = 0;
    const restGet = (pathname) => {
      const page = Number(new URL(`https://x/${pathname}`).searchParams.get("page"));
      if (page === 1) version += 1;
      return items(version * 1000, version * 1000 + 150).slice((page - 1) * 100, page * 100);
    };
    expect(() => fetchRestPages(restGet, "p")).toThrow(/確定できません/);
  });

  it("既にクエリがあるpathには & で足し、pickで配列を取り出す", () => {
    const calls = [];
    const items = fetchRestPages(
      (pathname) => {
        calls.push(pathname);
        return { workflow_runs: [{ id: 1 }] };
      },
      "repos/o/r/actions/runs?head_sha=abc",
      (body) => body.workflow_runs,
    );
    expect(items).toEqual([{ id: 1 }]);
    expect(calls).toEqual(["repos/o/r/actions/runs?head_sha=abc&per_page=100&page=1"]);
  });

  it("配列でない応答は不完全な結果として例外にする", () => {
    expect(() => fetchRestPages(() => ({ message: "x" }), "p")).toThrow(/配列ではありません/);
  });
});

describe("restReviewVersion", () => {
  it("本文が編集されたら版が変わる（RESTのレビューには更新時刻が無いため）", () => {
    const review = { submitted_at: "2026-01-02T00:00:00Z", body: "指摘A" };
    expect(restReviewVersion(review)).toMatch(/^2026-01-02T00:00:00Z#[0-9a-f]{12}$/);
    expect(restReviewVersion({ ...review, body: "指摘A（修正）" })).not.toBe(
      restReviewVersion(review),
    );
    expect(restReviewVersion({ ...review })).toBe(restReviewVersion(review));
  });
});

describe("toRestReviewThreads", () => {
  it("返信を返信元のthreadにまとめ、解決状態は不明（null）にする", () => {
    const threads = toRestReviewThreads([
      reviewComment(),
      reviewComment({
        id: 11,
        node_id: "PRRC_11",
        in_reply_to_id: 10,
        body: "返信",
        user: humanUser,
      }),
      reviewComment({ id: 12, node_id: "PRRC_12", line: null, path: "b.ts" }),
    ]);
    expect(threads).toHaveLength(2);
    expect(threads[0]).toMatchObject({
      id: "PRRC_10",
      isResolved: null,
      isOutdated: false,
      path: "src/App.tsx",
      line: 42,
    });
    // botのloginはGraphQLと同じく [bot] を外す。人のloginはそのまま
    expect(threads[0].comments.nodes.map((n) => `${n.author.login}:${n.body}`)).toEqual([
      "coderabbitai:指摘",
      "hondasports:返信",
    ]);
    // 差分が変わって行を失ったコメントは outdated
    expect(threads[1]).toMatchObject({ id: "PRRC_12", isOutdated: true, line: null });
  });

  it("ファイル単位のコメント（subject_type: file）は line が無くても outdated にしない", () => {
    const [fileLevel, outdated] = toRestReviewThreads([
      reviewComment({ id: 30, node_id: "PRRC_30", line: null, subject_type: "file" }),
      reviewComment({ id: 31, node_id: "PRRC_31", line: null, subject_type: "line" }),
    ]);
    expect(fileLevel).toMatchObject({ id: "PRRC_30", isOutdated: false });
    expect(outdated).toMatchObject({ id: "PRRC_31", isOutdated: true });
    expect(toFindings({ reviewThreads: [fileLevel, outdated] }).outdatedThreadCount).toBe(1);
  });

  it("返信元が見つからない返信も、取りこぼさず単独のthreadにする", () => {
    const threads = toRestReviewThreads([
      reviewComment({ id: 20, node_id: "PRRC_20", in_reply_to_id: 999 }),
    ]);
    expect(threads.map((t) => t.id)).toEqual(["PRRC_20"]);
  });
});

describe("toFindings（解決状態が不明なthread）", () => {
  it("未解決とは数えず別の件数で出し、未対応のまま残す", () => {
    const result = toFindings({
      reviewThreads: [thread({ id: "PRRC_1", isResolved: null })],
      handled: new Map([["PRRC_1", "2026-01-02T00:00:00Z"]]),
    });
    expect(result.unresolvedThreadCount).toBe(0);
    expect(result.unknownResolutionThreadCount).toBe(1);
    expect(result.findings[0]).toMatchObject({ id: "PRRC_1", resolutionUnknown: true });
    expect(result.unhandledCount).toBe(1);
  });

  it("GraphQLの結果（解決状態が真偽値）では出力の項目を増やさない", () => {
    const result = toFindings({ reviewThreads: [thread(), thread({ id: "x", isResolved: true })] });
    expect(result).not.toHaveProperty("unknownResolutionThreadCount");
    expect(result.findings[0]).not.toHaveProperty("resolutionUnknown");
  });
});

describe("fetchPullRequestFindings", () => {
  const restInput = {
    reviewComments: [reviewComment()],
    reviews: [
      {
        node_id: "PRR_1",
        state: "COMMENTED",
        body: "レビュー本文",
        html_url: "https://github.com/o/r/pull/1#pullrequestreview-1",
        submitted_at: "2026-01-02T00:00:00Z",
        user: botUser,
      },
    ],
    issueComments: [
      {
        node_id: "IC_1",
        body: "会話コメント",
        html_url: "https://github.com/o/r/pull/1#issuecomment-1",
        created_at: "2026-01-03T00:00:00Z",
        updated_at: "2026-01-03T00:05:00Z",
        user: botUser,
      },
    ],
  };

  it("GraphQLが使えなければRESTに切り替え、GraphQLと同じ形で返す", () => {
    const restGet = restWorld(restInput);
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      execGraphql: () => {
        throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
      },
      restGet,
    });
    expect(result.source).toBe("rest");
    expect(result.pullRequest).toEqual({
      number: 1,
      url: "https://github.com/o/r/pull/1",
      title: "t",
    });
    expect(result.reviews[0]).toMatchObject({
      id: "PRR_1",
      state: "COMMENTED",
      submittedAt: "2026-01-02T00:00:00Z",
      updatedAt: restReviewVersion(restInput.reviews[0]),
      author: { login: "coderabbitai" },
    });
    expect(result.comments[0]).toMatchObject({
      id: "IC_1",
      updatedAt: "2026-01-03T00:05:00Z",
      author: { login: "coderabbitai" },
    });

    const findings = toFindings({ ...result, handled: new Map() });
    expect(findings.unknownResolutionThreadCount).toBe(1);
    expect(findings.reviewFindingCount).toBe(1);
    expect(findings.issueCommentCount).toBe(1);
    expect(findings.unhandledCount).toBe(3);
  });

  it("403以外のGraphQLの失敗では切り替えず、そのまま例外にする", () => {
    const restGet = restWorld(restInput);
    expect(() =>
      fetchPullRequestFindings({
        owner: "o",
        name: "r",
        number: 1,
        execGraphql: () => {
          throw new Error("HTTP 502");
        },
        restGet,
      }),
    ).toThrow(/502/);
    expect(restGet.calls).toEqual([]);
  });

  it("GraphQLが使えるときはRESTを呼ばず、source は graphql", () => {
    const restGet = restWorld(restInput);
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      execGraphql: ({ query }) => {
        const empty = { pageInfo: { hasNextPage: false }, nodes: [] };
        return {
          repository: {
            pullRequest: {
              number: 1,
              url: "u",
              title: "t",
              reviewThreads: empty,
              reviews: empty,
              comments: empty,
              query,
            },
          },
        };
      },
      restGet,
    });
    expect(result.source).toBe("graphql");
    expect(restGet.calls).toEqual([]);
  });

  it("api: rest はGraphQLを呼ばない", () => {
    let graphqlCalls = 0;
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      api: "rest",
      execGraphql: () => {
        graphqlCalls += 1;
        return {};
      },
      restGet: restWorld(restInput),
    });
    expect(result.source).toBe("rest");
    expect(graphqlCalls).toBe(0);
  });
});

describe("runCollectPrFindings（GraphQLが使えない環境）", () => {
  it("FAILせず、RESTで取ったことと候補を出力する", () => {
    const lines = [];
    const code = runCollectPrFindings({
      pr: "1",
      readRemotes: () => [{ name: "origin", url: "https://github.com/o/r.git" }],
      viewRepository: () => {
        throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
      },
      execGraphql: () => {
        throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
      },
      restGet: restWorld({ reviewComments: [reviewComment()] }),
      log: (line) => lines.push(line),
    });
    expect(code).toBe(0);
    expect(lines[0]).toBe("PR_FINDINGS status: PASS");
    const report = JSON.parse(lines[1]);
    expect(report).toMatchObject({
      repo: "o/r",
      pr: 1,
      source: "rest",
      unresolvedThreadCount: 0,
      unknownResolutionThreadCount: 1,
    });
  });
});

// ---------------------------------------------------------------- ccr/review_threads（#1931）

const CCR_ROUTE = "repos/o/r/pulls/1/ccr/review_threads";
const ccrElement = (commentIds, over = {}) => ({
  resolved: true,
  outdated: false,
  path: "src/App.tsx",
  line: 42,
  comment_ids: commentIds,
  ...over,
});

describe("hasCcrReviewThreadsGuidance", () => {
  it("403の本文が ccr/review_threads を案内しているときだけ true", () => {
    expect(hasCcrReviewThreadsGuidance(GRAPHQL_FORBIDDEN_CCR)).toBe(true);
    expect(hasCcrReviewThreadsGuidance(GRAPHQL_FORBIDDEN)).toBe(false);
    expect(hasCcrReviewThreadsGuidance("")).toBe(false);
    expect(hasCcrReviewThreadsGuidance(undefined)).toBe(false);
  });

  it("GraphqlUnavailableError は、本文に案内があったかを後から読める", () => {
    expect(new GraphqlUnavailableError(GRAPHQL_FORBIDDEN_CCR).ccrReviewThreadsAdvised).toBe(true);
    expect(new GraphqlUnavailableError(GRAPHQL_FORBIDDEN).ccrReviewThreadsAdvised).toBe(false);
  });
});

describe("resolveRepository（案内の記録）", () => {
  it("gh repo view が受けた案内を、実行中の状態に記録する", () => {
    const graphqlState = createGraphqlState();
    resolveRepository({
      readRemotes: () => [{ name: "origin", url: "git@github.com:o/r.git" }],
      viewRepository: () => {
        throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN_CCR);
      },
      graphqlState,
    });
    expect(graphqlState.ccrReviewThreads).toBe(true);
  });

  it("案内の無い403では記録しない", () => {
    const graphqlState = createGraphqlState();
    resolveRepository({
      readRemotes: () => [{ name: "origin", url: "git@github.com:o/r.git" }],
      viewRepository: () => {
        throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
      },
      graphqlState,
    });
    expect(graphqlState.ccrReviewThreads).toBe(false);
  });
});

describe("fetchPullRequestFindings（ccr/review_threads で解決状態を埋める）", () => {
  const advised = () => {
    throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN_CCR);
  };
  const notAdvised = () => {
    throw new GraphqlUnavailableError(GRAPHQL_FORBIDDEN);
  };
  // thread A: 返信元 id 10（返信 11）、thread B: 返信元 id 20
  const reviewComments = [
    reviewComment({ id: 10, node_id: "PRRC_10" }),
    reviewComment({ id: 11, node_id: "PRRC_11", in_reply_to_id: 10, body: "返信" }),
    reviewComment({ id: 20, node_id: "PRRC_20", path: "b.ts", line: 5 }),
  ];
  const fetchWith = ({ ccr, execGraphql = advised, ...over } = {}) => {
    const restGet = restWorld({ reviewComments, ccr });
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      execGraphql,
      restGet,
      ...over,
    });
    return { result, restGet };
  };
  const stateOf = (result) =>
    Object.fromEntries(
      result.reviewThreads.map((t) => [
        t.id,
        [t.isResolved, t.isOutdated] /* 解決状態, outdated */,
      ]),
    );

  it("案内つき403なら ccr を1回呼び、返信元の id を含む要素の resolved・outdated を使う", () => {
    const { result, restGet } = fetchWith({
      ccr: [
        ccrElement([10, 11], { resolved: true, outdated: true, line: null }),
        ccrElement([20], { resolved: false, outdated: false }),
      ],
    });
    expect(restGet.calls.filter((c) => c.startsWith(CCR_ROUTE))).toEqual([CCR_ROUTE]);
    expect(stateOf(result)).toEqual({ PRRC_10: [true, true], PRRC_20: [false, false] });
    expect(result.threadStateSource).toBe("ccr");
    // 解決済みthreadは未対応findingに残らない。未解決は残る
    const findings = toFindings({ ...result, handled: new Map() });
    expect(findings.resolvedThreadCount).toBe(1);
    expect(findings.unresolvedThreadCount).toBe(1);
    expect(findings).not.toHaveProperty("unknownResolutionThreadCount");
    expect(findings.unhandled.map((u) => u.id)).toEqual(["PRRC_20"]);
  });

  it("案内なし403では ccr を呼ばず、threadは不明のまま", () => {
    const { result, restGet } = fetchWith({
      execGraphql: notAdvised,
      ccr: [ccrElement([10, 11]), ccrElement([20])],
    });
    expect(restGet.calls.some((c) => c.includes("/ccr/"))).toBe(false);
    expect(stateOf(result)).toEqual({ PRRC_10: [null, false], PRRC_20: [null, false] });
    expect(result).not.toHaveProperty("threadStateSource");
  });

  it("api: rest で強制しても、案内を見ていなければ ccr を呼ばない", () => {
    const { result, restGet } = fetchWith({ api: "rest", ccr: [ccrElement([10, 11])] });
    expect(restGet.calls.some((c) => c.includes("/ccr/"))).toBe(false);
    expect(result).not.toHaveProperty("threadStateSource");
  });

  it("api: rest でも、実行中の状態に案内が記録されていれば ccr を呼ぶ", () => {
    const { result, restGet } = fetchWith({
      api: "rest",
      graphqlState: { ccrReviewThreads: true },
      ccr: [ccrElement([10, 11]), ccrElement([20])],
    });
    expect(restGet.calls.filter((c) => c.startsWith(CCR_ROUTE))).toHaveLength(1);
    expect(stateOf(result)).toEqual({ PRRC_10: [true, false], PRRC_20: [true, false] });
  });

  it("GraphQLが使えるときは ccr を呼ばず、threadStateSource も出さない", () => {
    const empty = { pageInfo: { hasNextPage: false }, nodes: [] };
    const restGet = restWorld({ ccr: [] });
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      execGraphql: () => ({
        repository: {
          pullRequest: {
            number: 1,
            url: "u",
            title: "t",
            reviewThreads: empty,
            reviews: empty,
            comments: empty,
          },
        },
      }),
      restGet,
    });
    expect(result.source).toBe("graphql");
    expect(restGet.calls).toEqual([]);
    expect(result).not.toHaveProperty("threadStateSource");
  });

  it("ccr の呼び出しが失敗（404）しても例外にせず、threadは不明のまま", () => {
    const { result } = fetchWith({ ccr: undefined });
    expect(stateOf(result)).toEqual({ PRRC_10: [null, false], PRRC_20: [null, false] });
    expect(result.source).toBe("rest");
    expect(result).not.toHaveProperty("threadStateSource");
  });

  const malformed = {
    "配列でない（オブジェクト）": { resolved: true, comment_ids: [10, 20] },
    "配列でない（null）": null,
    "resolved が文字列": [
      ccrElement([10, 11], { resolved: "true" }),
      ccrElement([20], { resolved: "false" }),
    ],
    "resolved が無い": [
      ccrElement([10, 11], { resolved: undefined }),
      ccrElement([20], { resolved: undefined }),
    ],
    "comment_ids が無い": [ccrElement(undefined), ccrElement(undefined)],
    "comment_ids が文字列の配列": [ccrElement(["10", "11"]), ccrElement(["20"])],
    "comment_ids が配列でない": [ccrElement(10), ccrElement(20)],
    要素がオブジェクトでない: [null, "x", 3],
  };
  for (const [name, ccr] of Object.entries(malformed)) {
    it(`形が違う応答は使わず、不明のまま: ${name}`, () => {
      const { result } = fetchWith({ ccr });
      expect(stateOf(result)).toEqual({ PRRC_10: [null, false], PRRC_20: [null, false] });
      expect(result).not.toHaveProperty("threadStateSource");
    });
  }

  it("形が違う要素だけを使わず、正しい要素は使う", () => {
    const { result } = fetchWith({
      ccr: [ccrElement([10, 11], { resolved: "true" }), ccrElement([20], { resolved: true })],
    });
    expect(stateOf(result)).toEqual({ PRRC_10: [null, false], PRRC_20: [true, false] });
    expect(result.threadStateSource).toBe("ccr");
  });

  it("ccr の応答に無いthreadだけが不明のまま残る", () => {
    const { result } = fetchWith({ ccr: [ccrElement([20], { resolved: true })] });
    expect(stateOf(result)).toEqual({ PRRC_10: [null, false], PRRC_20: [true, false] });
    const findings = toFindings({ ...result, handled: new Map() });
    expect(findings.unknownResolutionThreadCount).toBe(1);
    expect(findings.resolvedThreadCount).toBe(1);
  });

  it("ccr にだけある未解決のthread（REST取得の後に追加）は、未解決のthreadとして足す", () => {
    const { result } = fetchWith({
      ccr: [
        ccrElement([10, 11]),
        ccrElement([20]),
        ccrElement([99], { resolved: false, outdated: true, path: "c.ts", line: null }),
      ],
    });
    expect(result.reviewThreads.map((t) => t.id)).toEqual(["PRRC_10", "PRRC_20", "ccr:99"]);
    expect(result.reviewThreads[2]).toMatchObject({
      isResolved: false,
      isOutdated: true,
      path: "c.ts",
      line: null,
    });
    const findings = toFindings({ ...result, handled: new Map() });
    expect(findings.unresolvedThreadCount).toBe(1);
    expect(findings.unhandled.map((u) => u.id)).toEqual(["ccr:99"]);
    // 本文が空だと分からないので、REST取得の後に追加されたことが本文で分かる
    const added = findings.findings.find((f) => f.id === "ccr:99");
    expect(added.body).toContain("REST取得の後に追加");
    expect(added.path).toBe("c.ts");
  });

  it("ccr にだけある要素でも、解決済み（resolved: true）なら足さない", () => {
    const { result } = fetchWith({
      ccr: [ccrElement([10, 11]), ccrElement([20]), ccrElement([99], { resolved: true })],
    });
    expect(result.reviewThreads.map((t) => t.id)).toEqual(["PRRC_10", "PRRC_20"]);
    expect(toFindings({ ...result, handled: new Map() }).unresolvedThreadCount).toBe(0);
  });

  it("形が違う、ccr にだけある要素は足さない（outdated が boolean でなければ false）", () => {
    const { result } = fetchWith({
      ccr: [
        ccrElement([10, 11]),
        ccrElement([20]),
        ccrElement([98], { resolved: "false" }),
        ccrElement([97], { resolved: false, outdated: "yes" }),
      ],
    });
    expect(result.reviewThreads.map((t) => t.id)).toEqual(["PRRC_10", "PRRC_20", "ccr:97"]);
    expect(result.reviewThreads[2].isOutdated).toBe(false);
  });

  it("REST側のthreadに対応する要素は、重複して足さない", () => {
    const { result } = fetchWith({
      ccr: [ccrElement([10, 11], { resolved: false }), ccrElement([20], { resolved: false })],
    });
    expect(result.reviewThreads.map((t) => t.id)).toEqual(["PRRC_10", "PRRC_20"]);
  });

  it("threadが無ければ ccr を呼ばず、threadStateSource も出さない", () => {
    const restGet = restWorld({ ccr: [] });
    const result = fetchPullRequestFindings({
      owner: "o",
      name: "r",
      number: 1,
      execGraphql: advised,
      restGet,
    });
    expect(restGet.calls.some((c) => c.includes("/ccr/"))).toBe(false);
    expect(result).not.toHaveProperty("threadStateSource");
  });
});

describe("runCollectPrFindings（ccr/review_threads）", () => {
  const run = ({ forbidden, ccr }) => {
    const lines = [];
    const restGet = restWorld({
      reviewComments: [reviewComment({ id: 10, node_id: "PRRC_10" })],
      ccr,
    });
    const code = runCollectPrFindings({
      pr: "1",
      readRemotes: () => [{ name: "origin", url: "https://github.com/o/r.git" }],
      viewRepository: () => {
        throw new GraphqlUnavailableError(forbidden);
      },
      restGet,
      log: (line) => lines.push(line),
    });
    return { code, report: JSON.parse(lines[1]), restGet };
  };

  it("gh repo view が受けた案内で ccr を使い、埋めたときだけ threadStateSource: ccr を出す", () => {
    const { code, report, restGet } = run({
      forbidden: GRAPHQL_FORBIDDEN_CCR,
      ccr: [ccrElement([10])],
    });
    expect(code).toBe(0);
    expect(restGet.calls.filter((c) => c.includes("/ccr/"))).toHaveLength(1);
    expect(report).toMatchObject({
      source: "rest",
      threadStateSource: "ccr",
      resolvedThreadCount: 1,
      unresolvedThreadCount: 0,
      unhandledCount: 0,
    });
    expect(report).not.toHaveProperty("unknownResolutionThreadCount");
  });

  it("案内が無ければ ccr を呼ばず、threadStateSource を出さない", () => {
    const { report, restGet } = run({ forbidden: GRAPHQL_FORBIDDEN, ccr: [ccrElement([10])] });
    expect(restGet.calls.some((c) => c.includes("/ccr/"))).toBe(false);
    expect(report).not.toHaveProperty("threadStateSource");
    expect(report.unknownResolutionThreadCount).toBe(1);
  });

  it("案内があっても ccr が404なら、threadStateSource を出さず不明のまま", () => {
    const { report } = run({ forbidden: GRAPHQL_FORBIDDEN_CCR, ccr: undefined });
    expect(report).not.toHaveProperty("threadStateSource");
    expect(report.unknownResolutionThreadCount).toBe(1);
  });
});

describe("parseArguments --api", () => {
  it("auto・rest だけを受け付ける", () => {
    expect(parseArguments(["--api", "rest"]).api).toBe("rest");
    expect(() => parseArguments(["--api", "graphql"])).toThrow(/--api/);
  });
});

describe("git remote からのリポジトリ選択（gh repo view が403のとき）", () => {
  it("git config の出力を remote ごとにまとめる", () => {
    expect(
      parseGitRemoteConfig(
        [
          "remote.origin.url git@github.com:alice/r.git",
          "remote.upstream.url https://github.com/o/r.git",
          "remote.upstream.gh-resolved base",
          "",
        ].join("\n"),
      ),
    ).toEqual([
      { name: "origin", url: "git@github.com:alice/r.git" },
      { name: "upstream", url: "https://github.com/o/r.git", ghResolved: "base" },
    ]);
  });

  it("gh repo set-default の印があれば、ghと同じくそのremoteを使う", () => {
    expect(
      selectRemoteRepository([
        { name: "origin", url: "git@github.com:alice/r.git" },
        { name: "upstream", url: "https://github.com/o/r.git", ghResolved: "base" },
      ]),
    ).toEqual({ owner: "o", name: "r" });
    expect(
      selectRemoteRepository([
        { name: "origin", url: "git@github.com:alice/r.git", ghResolved: "o/r" },
      ]),
    ).toEqual({ owner: "o", name: "r" });
  });

  it("印が無くremoteが別々のリポジトリを指すときは、推測せず --repo を求める", () => {
    expect(() =>
      selectRemoteRepository([
        { name: "origin", url: "git@github.com:alice/r.git" },
        { name: "upstream", url: "https://github.com/o/r.git" },
      ]),
    ).toThrow(/--repo/);
    expect(() => selectRemoteRepository([])).toThrow(/--repo/);
  });

  it("remoteが1つ、または全て同じリポジトリを指すならそれを使う", () => {
    expect(selectRemoteRepository([{ name: "origin", url: "https://github.com/o/r.git" }])).toEqual(
      { owner: "o", name: "r" },
    );
    expect(
      selectRemoteRepository([
        { name: "origin", url: "https://github.com/o/r.git" },
        { name: "mirror", url: "git@github.com:o/r.git" },
      ]),
    ).toEqual({ owner: "o", name: "r" });
  });
});

describe("resolveHead・forkからのPR", () => {
  const remotes = [
    { name: "origin", url: "git@github.com:alice/r.git" },
    { name: "upstream", url: "https://github.com/o/r.git" },
  ];

  it("追跡branchの remote の所有者と、リモート側のbranch名をheadにする", () => {
    expect(resolveHead({ upstream: "origin/fix/a\n", currentBranch: "local-a", remotes })).toEqual({
      owner: "alice",
      branch: "fix/a",
    });
  });

  it("追跡branchが無ければ、現在のbranch名だけを返す", () => {
    expect(resolveHead({ upstream: "", currentBranch: "fix/b\n", remotes })).toEqual({
      owner: undefined,
      branch: "fix/b",
    });
  });

  it("forkのheadは、baseではなくheadの所有者で探す", () => {
    const calls = [];
    const number = findPullRequestNumberRest({
      owner: "o",
      name: "r",
      head: { owner: "alice", branch: "fix/a" },
      restGet: (pathname) => {
        calls.push(pathname);
        return [{ number: 9, state: "open" }];
      },
    });
    expect(number).toBe(9);
    expect(calls[0]).toContain(
      `repos/o/r/pulls?state=all&head=${encodeURIComponent("alice:fix/a")}`,
    );
  });
});
