import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FINDING_BODY_LIMIT = 1000;
const PAGE_SIZE = 100;
const THREAD_COMMENT_PAGE_SIZE = 20;

const THREADS_PAGE_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number
      url
      title
      reviewThreads(first: ${PAGE_SIZE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          comments(first: ${THREAD_COMMENT_PAGE_SIZE}) {
            pageInfo { hasNextPage }
            nodes {
              author { login }
              body
              url
              createdAt
              updatedAt
            }
          }
        }
      }
    }
  }
}`;

const REVIEWS_PAGE_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviews(first: ${PAGE_SIZE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          state
          body
          url
          submittedAt
          updatedAt
          author { login }
        }
      }
    }
  }
}`;

const ISSUE_COMMENTS_PAGE_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      comments(first: ${PAGE_SIZE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          body
          url
          createdAt
          updatedAt
          author { login }
        }
      }
    }
  }
}`;

const COLLECTION_SCOPE =
  "inline review threads (unresolved) + non-empty submitted review bodies (all states) + PR issue comments";

// CommonMark link reference definition: optional ≤3-space indent, label,
// colon, destination (bare token or <...>), optional quoted/parenthesized
// title, end of line. A line with trailing unquoted text (e.g.
// `[todo]: fix the thing`) is NOT a definition — it renders as text and
// must be kept.
// Bare destinations follow CommonMark loosely: no whitespace/angle
// brackets, parens only in balanced non-nested groups (so `/u(rl` or `<x`
// is not a destination and the line stays). Parenthesized titles likewise
// forbid unescaped `(` inside.
const LINK_REFERENCE_LINE_PATTERN =
  /^ {0,3}\[[^\]\n]+\]:\s*(<[^>\n]*>|(?:[^\s()<>\\]|\\.|\([^()\n\\]*\))+)(\s+("([^"\\\n]|\\.)*"|'([^'\\\n]|\\.)*'|\(([^()\\\n]|\\.)*\)))?\s*$/;
const FENCE_MARKER_PATTERN = /^(`{3,}|~{3,})/;
const FENCE_CLOSER_PATTERN = /^(`{3,}|~{3,})\s*$/;

/**
 * Mask inline code spans (`` `...` ``) so stripping never touches text that
 * renders on GitHub. An opener backtick run pairs with the next run of the
 * exact same length; unclosed runs stay normal text, matching CommonMark.
 */
function maskInlineCode(text) {
  const runs = [];
  for (const match of text.matchAll(/`+/g)) {
    runs.push({ start: match.index, end: match.index + match[0].length });
  }
  const used = new Array(runs.length).fill(false);
  const spans = [];
  for (let i = 0; i < runs.length; i += 1) {
    if (used[i]) continue;
    const length = runs[i].end - runs[i].start;
    for (let j = i + 1; j < runs.length; j += 1) {
      if (used[j]) continue;
      if (runs[j].end - runs[j].start !== length) continue;
      spans.push([runs[i].start, runs[j].end]);
      // Backtick runs between the pair sit inside the code span and are
      // literal text; they must not pair again outside it.
      for (let k = i; k <= j; k += 1) used[k] = true;
      break;
    }
  }
  const saved = [];
  let masked = "";
  let last = 0;
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    // NUL cannot appear in a GitHub body, so the sentinel never collides
    // with real content the way a space-padded marker could.
    masked += text.slice(last, start);
    masked += `\u0000${saved.length}\u0000`;
    saved.push(text.slice(start, end));
    last = end;
  }
  masked += text.slice(last);
  return { masked, saved };
}

function stripHtmlComments(text) {
  const chunks = [];
  let cursor = 0;
  // 未閉鎖の開始記号ごとに残り全文を再探索しないため、正規表現は使わない。
  for (;;) {
    const start = text.indexOf("<!--", cursor);
    if (start === -1) break;
    const end = text.indexOf("-->", start + 4);
    if (end === -1) break;
    chunks.push(text.slice(cursor, start));
    cursor = end + 3;
  }
  chunks.push(text.slice(cursor));
  return chunks.join("");
}

/**
 * Remove markup that GitHub renders invisible: HTML comments (single- and
 * multi-line) and whole-line link reference definitions (`[label]: target`),
 * then collapse runs of 3+ blank lines (created by removal) down to 2.
 * Fenced code blocks and inline code are kept verbatim — markup inside them
 * is visible. Visible text is never removed.
 */
export function stripInvisibleMarkup(body) {
  const input = String(body ?? "");
  if (!input) return { body: input, strippedChars: 0 };

  // Split into verbatim (fenced code) and normal regions. Fences toggle on
  // lines whose trimmed content starts with 3+ of the same marker char.
  const lines = input.split("\n");
  const parts = [];
  let fence = null;
  let buffer = [];
  const pushBuffer = (kind) => {
    if (buffer.length === 0) return;
    parts.push({ kind, text: buffer.join("\n") });
    buffer = [];
  };
  for (const line of lines) {
    const trimmed = line.trim();
    if (fence) {
      buffer.push(line);
      // A closer is marker chars only (plus trailing whitespace) — a line like
      // ```info inside a fence is content, not a close.
      const closer = trimmed.match(FENCE_CLOSER_PATTERN);
      if (closer && closer[1][0] === fence.char && closer[1].length >= fence.len) {
        pushBuffer("verbatim");
        fence = null;
      }
      continue;
    }
    // A backtick fence's info string may not itself contain backticks, but
    // treating any 3+-marker line as an opener is safe: it still stays verbatim.
    const opener = trimmed.match(FENCE_MARKER_PATTERN);
    if (opener) {
      pushBuffer("normal");
      buffer.push(line);
      fence = { char: opener[1][0], len: opener[1].length };
      continue;
    }
    buffer.push(line);
  }
  // A fence left open at EOF is a code block through end of document —
  // its content renders as literal code, so it stays verbatim.
  pushBuffer(fence ? "verbatim" : "normal");

  const stripped = parts.map((part) => {
    if (part.kind === "verbatim") return part.text;
    const { masked, saved } = maskInlineCode(part.text);
    let text = stripHtmlComments(masked);
    text = text
      .split("\n")
      .filter((line) => !LINK_REFERENCE_LINE_PATTERN.test(line))
      .join("\n");
    // Collapse 3+ consecutive blank (whitespace-only) lines to 2.
    const out = [];
    let blanks = 0;
    for (const line of text.split("\n")) {
      if (line.trim() === "") {
        blanks += 1;
        if (blanks > 2) continue;
      } else {
        blanks = 0;
      }
      out.push(line);
    }
    text = out.join("\n");
    for (let i = 0; i < saved.length; i += 1) {
      // Function replacement: saved spans may contain $&, $$, $', $`
      // which String.replace would otherwise interpret as substitution
      // patterns.
      text = text.replace(`\u0000${i}\u0000`, () => saved[i]);
    }
    return text;
  });

  const result = stripped.join("\n");
  return { body: result, strippedChars: input.length - result.length };
}

function toCommentSummary(comment) {
  const original = String(comment?.body ?? "");
  const normalized = stripInvisibleMarkup(original);
  // An empty original carries no markup — invisibleOnly means the body
  // was *entirely* invisible markup, not that it was absent.
  const invisibleOnly = original.trim() !== "" && normalized.body.trim() === "";
  const body = invisibleOnly ? "" : normalized.body;
  return {
    author: comment?.author?.login ?? null,
    url: comment?.url ?? null,
    createdAt: comment?.createdAt ?? null,
    updatedAt: comment?.updatedAt ?? null,
    bodyTruncated: body.length > FINDING_BODY_LIMIT,
    body: body.slice(0, FINDING_BODY_LIMIT),
    ...(normalized.strippedChars ? { strippedChars: normalized.strippedChars } : {}),
    ...(invisibleOnly ? { bodyInvisibleOnly: true } : {}),
  };
}

/**
 * Read a handled-findings record: lines of `<finding id> <updatedAt>` where the
 * version is the candidate's updatedAt at the time it was verified (a content
 * identifier, not a wall-clock timestamp). The version is required — an id-only
 * record could never expire and is rejected as invalid input. Handled records
 * apply only to reviews and issue comments; unresolved threads stay unhandled
 * until resolved on GitHub.
 */
export function parseHandledContent(content) {
  const handled = new Map();
  for (const line of String(content ?? "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [id, updatedAt] = trimmed.split(/\s+/, 2);
    if (!updatedAt) {
      throw new Error(
        `handled記録の形式が不正です: "${trimmed}"（確認した候補の updatedAt を必ず付けてください）`,
      );
    }
    handled.set(id, updatedAt);
  }
  return handled;
}

export function readHandledFile(handledPath) {
  return parseHandledContent(readFileSync(handledPath, "utf8"));
}

function isUnhandled(finding, handled) {
  // A thread's own resolve state on GitHub is its handled marker: an unresolved
  // thread always counts as unhandled, since replies can be added or edited
  // without changing the first comment's version.
  if (finding.kind === "review_thread") return true;
  return handled.get(finding.id) !== finding.updatedAt;
}

/**
 * Fetch every page of a PR connection. Returns the full node list plus the last
 * seen pullRequest object (for top-level fields). Throws when the PR is missing
 * or a page fetch fails, so a partial collection is never reported as complete.
 */
export function fetchConnectionPages({ query, variables, select, execGraphql }) {
  const nodes = [];
  let after = null;
  let pullRequest = null;
  for (;;) {
    const data = execGraphql({ query, variables: { ...variables, after } });
    pullRequest = data?.repository?.pullRequest;
    if (!pullRequest) {
      throw new Error(
        `PR が見つかりません: ${variables.owner}/${variables.name}#${variables.number}`,
      );
    }
    const connection = select(pullRequest);
    nodes.push(...(connection?.nodes ?? []));
    if (!connection?.pageInfo?.hasNextPage) break;
    after = connection.pageInfo.endCursor;
  }
  return { nodes, pullRequest };
}

/**
 * Convert collected PR data into managed findings. The canonical finding id is
 * the GitHub node id, which never changes when other findings are resolved or
 * added; `seq` (f1..fn, ordered by first activity) is display-only.
 */
/** review threadを指摘findingへ変換し、thread状態を集計する。 */
function collectReviewThreadFindings(reviewThreads) {
  let resolvedThreadCount = 0;
  let outdatedThreadCount = 0;
  let truncatedCommentThreads = 0;
  let unknownResolutionThreadCount = 0;
  const findings = [];

  for (const thread of reviewThreads) {
    if (thread.isResolved === true) {
      resolvedThreadCount += 1;
      continue;
    }
    // RESTで取ったthreadは解決状態が分からない（null）。解決済みとみなさず候補に残す
    const resolutionUnknown = thread.isResolved === null;
    if (resolutionUnknown) unknownResolutionThreadCount += 1;
    if (thread.isOutdated) outdatedThreadCount += 1;
    const commentsTruncated = Boolean(thread.comments?.pageInfo?.hasNextPage);
    if (commentsTruncated) truncatedCommentThreads += 1;
    const commentNodes = thread.comments?.nodes ?? [];
    const firstComment = toCommentSummary(commentNodes[0] ?? null);
    findings.push({
      kind: "review_thread",
      id: thread.id,
      path: thread.path,
      line: thread.line,
      author: firstComment.author,
      url: firstComment.url,
      outdated: Boolean(thread.isOutdated),
      commentsTruncated,
      commentCount: commentNodes.length,
      createdAt: firstComment.createdAt,
      updatedAt: firstComment.updatedAt,
      bodyTruncated: firstComment.bodyTruncated,
      body: firstComment.body,
      ...(firstComment.strippedChars ? { strippedChars: firstComment.strippedChars } : {}),
      ...(firstComment.bodyInvisibleOnly ? { bodyInvisibleOnly: true } : {}),
      ...(resolutionUnknown ? { resolutionUnknown: true } : {}),
      replies: commentNodes.slice(1).map(toCommentSummary),
    });
  }

  return {
    findings,
    resolvedThreadCount,
    outdatedThreadCount,
    truncatedCommentThreads,
    unknownResolutionThreadCount,
  };
}

/** submitted review 1件を指摘findingへ変換する。 */
function toReviewFinding(review) {
  const normalized = stripInvisibleMarkup(String(review.body ?? ""));
  const invisibleOnly = normalized.body.trim() === "";
  const body = invisibleOnly ? "" : normalized.body;
  return {
    kind: "review",
    id: review.id,
    state: review.state,
    author: review.author?.login ?? null,
    url: review.url ?? null,
    createdAt: review.submittedAt ?? null,
    updatedAt: review.updatedAt ?? review.submittedAt ?? null,
    bodyTruncated: body.length > FINDING_BODY_LIMIT,
    body: body.slice(0, FINDING_BODY_LIMIT),
    ...(normalized.strippedChars ? { strippedChars: normalized.strippedChars } : {}),
    ...(invisibleOnly ? { bodyInvisibleOnly: true } : {}),
  };
}

/** 空でないsubmitted reviewを指摘findingへ変換する。 */
function collectReviewFindings(reviews) {
  return reviews.filter((review) => String(review.body ?? "").trim() !== "").map(toReviewFinding);
}

/** issue comment 1件を指摘findingへ変換する。 */
function toIssueCommentFinding(comment) {
  const summary = toCommentSummary(comment);
  return {
    kind: "issue_comment",
    id: comment.id,
    author: summary.author,
    url: summary.url,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    bodyTruncated: summary.bodyTruncated,
    body: summary.body,
    ...(summary.strippedChars ? { strippedChars: summary.strippedChars } : {}),
    ...(summary.bodyInvisibleOnly ? { bodyInvisibleOnly: true } : {}),
  };
}

/** 全種類の指摘を時系列順に連番付きで結合する。 */
function combineFindings({ threadFindings, reviewFindings, commentFindings }) {
  return [...threadFindings, ...reviewFindings, ...commentFindings]
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")))
    .map((finding, index) => ({ seq: `f${index + 1}`, ...finding }));
}

/** 未処理指摘の要約項目へ変換する。 */
function toUnhandledSummary(finding) {
  return {
    kind: finding.kind,
    id: finding.id,
    url: finding.url,
    author: finding.author,
    bodyTruncated: finding.bodyTruncated || undefined,
    commentsTruncated: finding.commentsTruncated || undefined,
  };
}

/** review thread・review・issue commentを統合し、処理状況付きの指摘一覧へ変換する。 */
export function toFindings({ reviewThreads = [], reviews = [], comments = [], handled } = {}) {
  const threadCollection = collectReviewThreadFindings(reviewThreads);

  // Eligibility (non-empty submitted review bodies) is decided on the ORIGINAL
  // body so stripping never changes which reviews are collected.
  const reviewFindings = collectReviewFindings(reviews);
  const commentFindings = comments.map(toIssueCommentFinding);
  const findings = combineFindings({
    threadFindings: threadCollection.findings,
    reviewFindings,
    commentFindings,
  });

  const handledMap = handled ?? new Map();
  const unhandled = findings.filter((finding) => isUnhandled(finding, handledMap));

  return {
    scope: COLLECTION_SCOPE,
    pagesComplete: true,
    handledProvided: handled !== undefined,
    // 解決状態が不明なthread（REST）は未解決とも解決済みとも数えず、下の件数で別に出す
    unresolvedThreadCount:
      threadCollection.findings.length - threadCollection.unknownResolutionThreadCount,
    resolvedThreadCount: threadCollection.resolvedThreadCount,
    outdatedThreadCount: threadCollection.outdatedThreadCount,
    reviewFindingCount: reviewFindings.length,
    issueCommentCount: commentFindings.length,
    truncatedCommentThreads: threadCollection.truncatedCommentThreads,
    // GraphQLの結果では常に0なので、出力を変えないよう件数があるときだけ載せる
    ...(threadCollection.unknownResolutionThreadCount > 0
      ? { unknownResolutionThreadCount: threadCollection.unknownResolutionThreadCount }
      : {}),
    unhandledCount: unhandled.length,
    unhandled: unhandled.map(toUnhandledSummary),
    findings,
  };
}

function gh(args, { cwd } = {}) {
  return execFileSync("gh", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    // 失敗時のstderrを例外に載せてGraphQLの403を見分けるため、端末へ流さない
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// ---------------------------------------------------------------- GraphQLが使えない環境

const GRAPHQL_UNAVAILABLE_PATTERN = /GraphQL is not available|HTTP 403/i;

/** GraphQL（または内部でGraphQLを使う `gh pr view` 等）が使えない環境の応答か。 */
export function isGraphqlUnavailable(message) {
  return GRAPHQL_UNAVAILABLE_PATTERN.test(String(message ?? ""));
}

// クラウドセッションの403は、本文でthreadの解決状態を取るRESTの経路（ccr）を案内することがある
const CCR_REVIEW_THREADS_PATTERN = /ccr\/review_threads/;

/** GraphQLが使えない応答の本文が、`ccr/review_threads` を案内しているか。 */
export function hasCcrReviewThreadsGuidance(message) {
  return CCR_REVIEW_THREADS_PATTERN.test(String(message ?? ""));
}

/**
 * GraphQLが使えないことを表す例外。受け取った側はRESTに切り替える。
 * `ccrReviewThreadsAdvised` は、その応答の本文が `ccr/review_threads` を案内していたか。
 */
export class GraphqlUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "GraphqlUnavailableError";
    this.ccrReviewThreadsAdvised = hasCcrReviewThreadsGuidance(message);
  }
}

/**
 * 1回の実行で共有する、GraphQLが使えない応答から分かったこと。どこで403を受けても
 * （`gh repo view`・`gh pr view`・`gh pr checks`・`gh api graphql`）記録し、REST取得で使う。
 * `--wait` のように取得を繰り返す呼び出し側は、周回をまたいで同じものを渡す。
 */
export function createGraphqlState() {
  return { ccrReviewThreads: false };
}

/** GraphQLが使えない応答を受けたとき、その応答が案内していた経路を状態に残す。 */
export function recordGraphqlUnavailable(state, error) {
  if (state && error?.ccrReviewThreadsAdvised) state.ccrReviewThreads = true;
}

export const API_MODES = ["auto", "rest"];

function ghGraphql({ query, variables, cwd }) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(variables)) {
    if (value === null || value === undefined) continue;
    args.push(typeof value === "number" ? "-F" : "-f", `${key}=${value}`);
  }
  try {
    return JSON.parse(gh(args, { cwd })).data;
  } catch (error) {
    const stderr = String(error?.stderr ?? error?.message ?? "");
    if (isGraphqlUnavailable(stderr)) throw new GraphqlUnavailableError(stderr.trim());
    throw error;
  }
}

/** `gh api <path>` のREST応答をJSONで返す。 */
function ghRest(pathname, { cwd } = {}) {
  return JSON.parse(gh(["api", pathname], { cwd }));
}

const REST_PAGE_SIZE = 100;
const REST_MAX_PAGES = 50;

/**
 * RESTの一覧を全ページ取得する。`pick` で応答から配列を取り出す（配列そのものの応答なら省略）。
 * 上限ページを超えたら、途中までの結果を完全とみなさず例外にする。
 */
const REST_STABLE_ATTEMPTS = 3;

function fetchRestPagesOnce(restGet, pathname, pick) {
  const items = [];
  const separator = pathname.includes("?") ? "&" : "?";
  for (let page = 1; page <= REST_MAX_PAGES; page += 1) {
    const batch = pick(restGet(`${pathname}${separator}per_page=${REST_PAGE_SIZE}&page=${page}`));
    if (!Array.isArray(batch)) throw new Error(`REST応答が配列ではありません: ${pathname}`);
    items.push(...batch);
    if (batch.length < REST_PAGE_SIZE) return { items, pages: page };
  }
  throw new Error(`REST応答が${REST_MAX_PAGES}ページを超えました: ${pathname}`);
}

const itemKey = (item) => String(item?.node_id ?? item?.id ?? JSON.stringify(item));

/**
 * RESTの一覧を全ページ取得する。`pick` で応答から配列を取り出す（配列そのものの応答なら省略）。
 * 上限ページを超えたら、途中までの結果を完全とみなさず例外にする。
 *
 * ページ番号での取得は、取得の途中で前のページの項目が消えると、ページ境界をまたいで
 * 前へずれた項目を読み落とす（GraphQLのカーソルでは起きない）。2ページ以上あったときは
 * もう一度全件を取り、項目の並びが一致したときだけ完全とみなす。
 */
export function fetchRestPages(restGet, pathname, pick = (body) => body) {
  let previous = fetchRestPagesOnce(restGet, pathname, pick);
  if (previous.pages === 1) return previous.items;
  for (let attempt = 1; attempt < REST_STABLE_ATTEMPTS; attempt += 1) {
    const current = fetchRestPagesOnce(restGet, pathname, pick);
    const same =
      current.items.length === previous.items.length &&
      current.items.every((item, index) => itemKey(item) === itemKey(previous.items[index]));
    if (same) return current.items;
    previous = current;
  }
  throw new Error(
    `REST応答が取得中に変わり続け、全件を確定できません（${REST_STABLE_ATTEMPTS}回）: ${pathname}`,
  );
}

/** RESTのuser（botは `name[bot]`）をGraphQLのauthor（botは `name`）に揃える。 */
function toAuthor(user) {
  if (!user?.login) return null;
  const login = user.type === "Bot" ? user.login.replace(/\[bot\]$/, "") : user.login;
  return { login };
}

/**
 * RESTのレビューには更新時刻が無い。提出時刻だけを版にすると本文の編集を見逃し、
 * handled記録が古い本文のまま一致してしまうため、本文のハッシュを版に含める。
 */
export function restReviewVersion(review) {
  const digest = createHash("sha256")
    .update(String(review?.body ?? ""))
    .digest("hex")
    .slice(0, 12);
  return `${review?.submitted_at ?? ""}#${digest}`;
}

/**
 * inline comment（`pulls/{n}/comments`）を返信元ごとにthreadへまとめる。
 * RESTには解決状態が無いので `isResolved: null`（不明）にする。
 */
export function toRestReviewThreads(reviewComments) {
  const threads = new Map();
  const toNode = (comment) => ({
    author: toAuthor(comment.user),
    body: comment.body,
    url: comment.html_url,
    createdAt: comment.created_at,
    updatedAt: comment.updated_at,
  });
  const startThread = (comment) =>
    threads.set(comment.id, {
      id: comment.node_id,
      isResolved: null,
      // 差分が変わって行を失ったコメントは line が null になる（GraphQLの isOutdated に当たる）。
      // ファイル単位のコメント（subject_type: "file"）は初めから line を持たないので除く
      isOutdated: comment.subject_type !== "file" && comment.line == null,
      path: comment.path,
      line: comment.line ?? null,
      comments: { pageInfo: { hasNextPage: false }, nodes: [toNode(comment)] },
    });
  for (const comment of reviewComments) {
    if (!comment.in_reply_to_id) startThread(comment);
  }
  for (const comment of reviewComments) {
    if (!comment.in_reply_to_id) continue;
    const thread = threads.get(comment.in_reply_to_id);
    // 返信元が取れないコメントは、取りこぼさないよう単独のthreadとして扱う
    if (thread) thread.comments.nodes.push(toNode(comment));
    else startThread(comment);
  }
  return [...threads.values()];
}

/** `ccr/review_threads` の1要素が、解決状態として使える形か（形が違う要素は使わない）。 */
function isUsableCcrThread(element) {
  return (
    typeof element?.resolved === "boolean" &&
    Array.isArray(element.comment_ids) &&
    element.comment_ids.length > 0 &&
    element.comment_ids.every((id) => typeof id === "number")
  );
}

const CCR_ONLY_THREAD_NOTICE = "REST取得の後に追加されたthread（本文は未取得）。GitHubで確認する";

/** ccr にだけある未解決の要素を、REST由来のthreadと同じ形の未解決threadにする。 */
function toCcrOnlyThread(element) {
  return {
    id: `ccr:${element.comment_ids[0]}`,
    isResolved: false,
    isOutdated: typeof element.outdated === "boolean" ? element.outdated : false,
    path: typeof element.path === "string" ? element.path : null,
    line: typeof element.line === "number" ? element.line : null,
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          author: null,
          body: CCR_ONLY_THREAD_NOTICE,
          url: null,
          createdAt: null,
          updatedAt: null,
        },
      ],
    },
  };
}

/**
 * `ccr/review_threads`（Claude Codeのクラウドセッション用の経路）から、threadの解決状態を埋める。
 * 返信元コメントの `id` を `comment_ids` に含む要素の `resolved`・`outdated` を使う。
 * 呼び出しの失敗・応答の形の違い・対応する要素が無いthreadは、解決状態を不明（null）のままにする。
 * RESTの取得とccrの呼び出しの間に追加されたthreadは、ccr にだけある。未解決（resolved: false）の
 * ものは、判定から落とさないよう未解決のthreadとして足す（解決済みは判定に影響しないので足さない）。
 * 戻り値の `filled` は、状態を埋めた（REST由来の）threadの数。
 */
function fillThreadStateFromCcr({ restGet, base, number, reviewComments, threads }) {
  let elements;
  try {
    elements = restGet(`${base}/pulls/${number}/ccr/review_threads`);
  } catch {
    return { threads, filled: 0 };
  }
  if (!Array.isArray(elements)) return { threads, filled: 0 };
  const usable = elements.filter(isUsableCcrThread);
  // threadの `id` は返信元コメントの node_id。ccrの `comment_ids` は数値の `id` で対応づける
  const rootIdByNodeId = new Map(reviewComments.map((comment) => [comment.node_id, comment.id]));
  const restRootIds = new Set();
  let filled = 0;
  const merged = threads.map((thread) => {
    const rootId = rootIdByNodeId.get(thread.id);
    if (rootId === undefined) return thread;
    restRootIds.add(rootId);
    const element = usable.find((candidate) => candidate.comment_ids.includes(rootId));
    if (!element) return thread;
    filled += 1;
    return {
      ...thread,
      isResolved: element.resolved,
      isOutdated: typeof element.outdated === "boolean" ? element.outdated : thread.isOutdated,
    };
  });
  const ccrOnly = usable
    .filter((element) => element.resolved === false)
    .filter((element) => !element.comment_ids.some((id) => restRootIds.has(id)))
    .map(toCcrOnlyThread);
  return { threads: [...merged, ...ccrOnly], filled };
}

/**
 * RESTで、GraphQL版と同じ形の { pullRequest, reviewThreads, reviews, comments } を返す。
 * `ccrReviewThreads` が true（GraphQLの403が `ccr/review_threads` を案内していた）のときだけ、
 * threadの解決状態をそこから埋める。埋めたときだけ `threadStateSource: "ccr"` を付ける。
 */
export function fetchPullRequestFindingsRest({
  owner,
  name,
  number,
  restGet,
  ccrReviewThreads = false,
}) {
  const base = `repos/${owner}/${name}`;
  const pull = restGet(`${base}/pulls/${number}`);
  const reviewComments = fetchRestPages(restGet, `${base}/pulls/${number}/comments`);
  const reviews = fetchRestPages(restGet, `${base}/pulls/${number}/reviews`).map((review) => ({
    id: review.node_id,
    state: review.state,
    body: review.body,
    url: review.html_url,
    submittedAt: review.submitted_at ?? null,
    updatedAt: restReviewVersion(review),
    author: toAuthor(review.user),
  }));
  const comments = fetchRestPages(restGet, `${base}/issues/${number}/comments`).map((comment) => ({
    id: comment.node_id,
    body: comment.body,
    url: comment.html_url,
    createdAt: comment.created_at,
    updatedAt: comment.updated_at,
    author: toAuthor(comment.user),
  }));
  let reviewThreads = toRestReviewThreads(reviewComments);
  let threadStateSource;
  if (ccrReviewThreads && reviewThreads.length > 0) {
    const filled = fillThreadStateFromCcr({
      restGet,
      base,
      number,
      reviewComments,
      threads: reviewThreads,
    });
    reviewThreads = filled.threads;
    if (filled.filled > 0) threadStateSource = "ccr";
  }
  return {
    pullRequest: { number: pull.number, url: pull.html_url, title: pull.title },
    reviewThreads,
    reviews,
    comments,
    ...(threadStateSource ? { threadStateSource } : {}),
  };
}

// ---------------------------------------------------------------- 対象の特定

/**
 * git remote のURLから owner/name を取る。https・ssh（`git@host:owner/name`）・
 * プロキシ経由のURL（`http://proxy/git/owner/name`）のどれでも、末尾2つのpathを使う。
 */
export function parseRemoteRepository(url) {
  const trimmed = String(url ?? "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  const segments = trimmed.split(/[/:]/).filter(Boolean);
  if (segments.length < 2) return null;
  const [owner, name] = segments.slice(-2);
  if (!owner || !name || owner.includes("@")) return null;
  return { owner, name };
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** git remote の一覧（name・url・gh repo set-default の印 `gh-resolved`）を返す。 */
function gitRemotes(cwd) {
  let output = "";
  try {
    output = git(["config", "--get-regexp", "^remote\\..*\\.(url|gh-resolved)$"], cwd);
  } catch (error) {
    // 該当する設定が1つも無いと git config は終了コード1を返す
    if (error?.status !== 1) throw error;
  }
  return parseGitRemoteConfig(output);
}

/** `git config --get-regexp '^remote\..*\.(url|gh-resolved)$'` の出力を remote ごとにまとめる。 */
export function parseGitRemoteConfig(output) {
  const remotes = new Map();
  for (const line of String(output ?? "").split("\n")) {
    const match = /^remote\.(.+)\.(url|gh-resolved) (.*)$/.exec(line.trim());
    if (!match) continue;
    const [, remoteName, key, value] = match;
    const remote = remotes.get(remoteName) ?? { name: remoteName };
    if (key === "url") remote.url = value;
    else remote.ghResolved = value;
    remotes.set(remoteName, remote);
  }
  return [...remotes.values()];
}

/**
 * gh のリポジトリ選択が使えないときに、git remote から owner/name を決める。
 * gh と同じく `gh repo set-default` の印（`remote.<name>.gh-resolved`）があればそれを使う。
 * 印が無く、remote が別々のリポジトリを指していれば、推測せず --repo を求める
 * （別リポジトリの同じ番号のPRを判定しないため）。
 */
export function selectRemoteRepository(remotes) {
  const marked = remotes.filter((remote) => remote.ghResolved);
  if (marked.length === 1) {
    const [remote] = marked;
    // 値は "base"（その remote 自身）か、owner/name
    const explicit = /^[^/\s]+\/[^/\s]+$/.test(remote.ghResolved)
      ? (() => {
          const [owner, name] = remote.ghResolved.split("/");
          return { owner, name };
        })()
      : null;
    const parsed = explicit ?? parseRemoteRepository(remote.url);
    if (parsed) return parsed;
  }
  const candidates = new Map();
  for (const remote of remotes) {
    const parsed = parseRemoteRepository(remote.url);
    if (parsed) candidates.set(`${parsed.owner}/${parsed.name}`, parsed);
  }
  if (candidates.size === 1) return [...candidates.values()][0];
  throw new Error(
    candidates.size === 0
      ? "git remote から owner/name を読めません。--repo owner/name を指定してください"
      : `git remote が複数のリポジトリを指しています（${[...candidates.keys()].join(", ")}）。--repo owner/name を指定してください`,
  );
}

function ghRepoView(cwd) {
  try {
    const parsed = JSON.parse(gh(["repo", "view", "--json", "owner,name"], { cwd }));
    return { owner: parsed.owner?.login, name: parsed.name };
  } catch (error) {
    const stderr = String(error?.stderr ?? error?.message ?? "");
    if (isGraphqlUnavailable(stderr)) throw new GraphqlUnavailableError(stderr.trim());
    throw error;
  }
}

/**
 * owner/name を決める。`resolvedBy` は決めた方法（"arg" | "gh" | "remote"）。
 * `--repo` が無ければ今までどおり `gh repo view`（ghのリポジトリ選択）を使い、
 * GraphQLが使えないとき（`api: "rest"` を含む）だけ git remote から決める。
 */
export function resolveRepository({
  repo,
  cwd,
  api = "auto",
  readRemotes = gitRemotes,
  viewRepository = ghRepoView,
  graphqlState,
} = {}) {
  if (repo) {
    const [owner, name] = String(repo).split("/");
    if (!owner || !name) throw new Error(`--repo は owner/name 形式で指定してください: ${repo}`);
    return { owner, name, resolvedBy: "arg" };
  }
  if (api !== "rest") {
    try {
      return { ...viewRepository(cwd), resolvedBy: "gh" };
    } catch (error) {
      if (!(error instanceof GraphqlUnavailableError)) throw error;
      recordGraphqlUnavailable(graphqlState, error);
    }
  }
  let remotes;
  try {
    remotes = readRemotes(cwd);
  } catch (error) {
    throw new Error(
      `git remote を読めません。--repo owner/name を指定してください: ${String(error?.stderr ?? error?.message ?? "").trim()}`,
    );
  }
  return { ...selectRemoteRepository(remotes), resolvedBy: "remote" };
}

/**
 * PRのheadを決める。追跡branch（`<remote>/<branch>`）があれば、その remote の所有者と
 * リモート側のbranch名を使う（forkからのPRでもheadの所有者を取り違えない）。
 * 追跡branchが無ければ、現在のbranch名だけを返す（所有者はbaseと同じとみなす）。
 */
export function resolveHead({ upstream, currentBranch, remotes = [] }) {
  const ref = String(upstream ?? "").trim();
  // remote名に "/" が入る場合に備えて、長い名前から照合する
  const remote = [...remotes]
    .sort((a, b) => b.name.length - a.name.length)
    .find((candidate) => ref.startsWith(`${candidate.name}/`));
  if (remote) {
    return {
      owner: parseRemoteRepository(remote.url)?.owner,
      branch: ref.slice(remote.name.length + 1),
    };
  }
  return { owner: undefined, branch: String(currentBranch ?? "").trim() };
}

export function gitHead(cwd) {
  let upstream = "";
  try {
    upstream = git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], cwd);
  } catch {
    // 追跡branchが無い
  }
  return resolveHead({
    upstream,
    currentBranch: git(["branch", "--show-current"], cwd),
    remotes: gitRemotes(cwd),
  });
}

/**
 * 決めたリポジトリ（base）の中で、headに当たるPRの番号をRESTで探す。
 * リポジトリとPR番号を一組で決めるため、ghのリポジトリ選択には頼らない。
 * headの所有者が分からなければbaseの所有者とみなす。
 * openなPRが1件ならそれ、openが無くPRが1件だけならそれ（マージ後の確認）。それ以外は --pr を求める。
 */
export function findPullRequestNumberRest({ owner, name, head, restGet }) {
  const branch = head?.branch;
  if (!branch) throw new Error("現在のbranchが分かりません。--pr を指定してください");
  const headOwner = head.owner ?? owner;
  const pulls = fetchRestPages(
    restGet,
    `repos/${owner}/${name}/pulls?state=all&head=${encodeURIComponent(`${headOwner}:${branch}`)}`,
  );
  const open = pulls.filter((pull) => pull.state === "open");
  const candidates = open.length > 0 ? open : pulls;
  if (candidates.length === 1) return candidates[0].number;
  throw new Error(
    candidates.length === 0
      ? `${owner}/${name} に ${headOwner}:${branch} のPRが見つかりません。--pr を指定してください`
      : `${owner}/${name} に ${headOwner}:${branch} のPRが複数あります（${candidates.map((p) => `#${p.number}`).join(", ")}）。--pr を指定してください`,
  );
}

/**
 * PR番号を決める。`gh repo view` でリポジトリを決めたときは今までどおり `gh pr view` を使い、
 * それ以外（--repo・git remote）は、そのリポジトリの中でRESTで探す。
 */
export function resolvePullRequest({
  pr,
  cwd,
  repository,
  restGet = (pathname) => ghRest(pathname, { cwd }),
  readHead = gitHead,
} = {}) {
  if (pr) return Number(pr);
  if (repository?.resolvedBy === "gh") {
    const parsed = JSON.parse(gh(["pr", "view", "--json", "number"], { cwd }));
    if (!parsed.number)
      throw new Error("現在のbranchに紐付くPRが見つかりません。--pr を指定してください");
    return parsed.number;
  }
  return findPullRequestNumberRest({
    owner: repository.owner,
    name: repository.name,
    head: readHead(cwd),
    restGet,
  });
}

// ---------------------------------------------------------------- 取得

function fetchPullRequestFindingsGraphql({ owner, name, number, execGraphql }) {
  const variables = { owner, name, number };
  const threadsPage = fetchConnectionPages({
    query: THREADS_PAGE_QUERY,
    variables,
    select: (pr) => pr.reviewThreads,
    execGraphql,
  });
  const reviewsPage = fetchConnectionPages({
    query: REVIEWS_PAGE_QUERY,
    variables,
    select: (pr) => pr.reviews,
    execGraphql,
  });
  const commentsPage = fetchConnectionPages({
    query: ISSUE_COMMENTS_PAGE_QUERY,
    variables,
    select: (pr) => pr.comments,
    execGraphql,
  });
  return {
    pullRequest: threadsPage.pullRequest,
    reviewThreads: threadsPage.nodes,
    reviews: reviewsPage.nodes,
    comments: commentsPage.nodes,
  };
}

/**
 * PRの指摘候補を取る。`api: "auto"` はGraphQLで取り、GraphQLが使えない応答
 * （GraphqlUnavailableError）のときだけRESTに切り替える。`api: "rest"` は最初からREST。
 * 戻り値の `source` は実際に使った経路（"graphql" | "rest"）。
 * RESTでは、GraphQLの403が `ccr/review_threads` を案内していたとき（`graphqlState` に記録済みを含む）
 * だけ、threadの解決状態をそこから埋める。埋めたときは `threadStateSource: "ccr"` が付く。
 */
export function fetchPullRequestFindings({
  owner,
  name,
  number,
  cwd,
  execGraphql,
  restGet,
  api = "auto",
  graphqlState = createGraphqlState(),
} = {}) {
  const rest = restGet ?? ((pathname) => ghRest(pathname, { cwd }));
  const viaRest = () => ({
    ...fetchPullRequestFindingsRest({
      owner,
      name,
      number,
      restGet: rest,
      ccrReviewThreads: graphqlState.ccrReviewThreads,
    }),
    source: "rest",
  });
  if (api === "rest") return viaRest();
  const exec = execGraphql ?? (({ query, variables }) => ghGraphql({ query, variables, cwd }));
  try {
    return {
      ...fetchPullRequestFindingsGraphql({ owner, name, number, execGraphql: exec }),
      source: "graphql",
    };
  } catch (error) {
    if (!(error instanceof GraphqlUnavailableError)) throw error;
    recordGraphqlUnavailable(graphqlState, error);
    return viaRest();
  }
}

export function parseArguments(args) {
  const parsed = { cwd: process.cwd() };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--") continue;
    if (args[index] === "--pr") {
      parsed.pr = args[index + 1];
      index += 1;
    } else if (args[index] === "--repo") {
      parsed.repo = args[index + 1];
      index += 1;
    } else if (args[index] === "--handled") {
      parsed.handled = args[index + 1];
      index += 1;
    } else if (args[index] === "--api") {
      parsed.api = args[index + 1];
      index += 1;
      if (!API_MODES.includes(parsed.api)) {
        throw new Error(`--api には ${API_MODES.join(" か ")} を指定してください: ${parsed.api}`);
      }
    } else {
      throw new Error(`未知の引数: ${args[index]}`);
    }
  }
  return parsed;
}

export function runCollectPrFindings({
  pr,
  repo,
  cwd,
  execGraphql,
  restGet,
  readRemotes,
  viewRepository,
  readHead,
  handled,
  api = "auto",
  log = (line) => console.log(line),
} = {}) {
  const graphqlState = createGraphqlState();
  const repository = resolveRepository({
    repo,
    cwd,
    api,
    readRemotes,
    viewRepository,
    graphqlState,
  });
  const number = resolvePullRequest({ pr, cwd, repository, restGet, readHead });
  const { pullRequest, reviewThreads, reviews, comments, source, threadStateSource } =
    fetchPullRequestFindings({
      owner: repository.owner,
      name: repository.name,
      number,
      cwd,
      execGraphql,
      restGet,
      // git remote から決めたのは、GraphQLが使えないと分かったとき。残りもRESTで取る
      api: repository.resolvedBy === "remote" ? "rest" : api,
      graphqlState,
    });
  const handledMap = handled === undefined ? undefined : readHandledFile(handled);
  const result = toFindings({ reviewThreads, reviews, comments, handled: handledMap });

  const report = {
    repo: `${repository.owner}/${repository.name}`,
    pr: pullRequest.number,
    prUrl: pullRequest.url,
    title: pullRequest.title,
    // GraphQLで取れたときは今までと同じ出力にするため、RESTのときだけ載せる
    ...(source === "rest" ? { source: "rest" } : {}),
    // ccr/review_threads でthreadの解決状態を埋めたときだけ載せる
    ...(threadStateSource ? { threadStateSource } : {}),
    ...result,
  };

  log("PR_FINDINGS status: PASS");
  log(JSON.stringify(report, null, 2));
  return 0;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = runCollectPrFindings(parseArguments(process.argv.slice(2)));
  } catch (error) {
    console.log("PR_FINDINGS status: FAIL");
    console.log(`error: ${error.message}`);
    process.exitCode = 1;
  }
}
