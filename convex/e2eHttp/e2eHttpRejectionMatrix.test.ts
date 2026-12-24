import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { ActionCtx } from "../_generated/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { e2ePurgeOrphansHandler } from "../e2ePurge";
import { e2eCleanupAuthCheckHandler } from "./e2eAuth";
import { e2eCleanupHandler } from "./e2eCleanup";
import {
  e2eSeedAiExpenseDraftHandler,
  e2eSeedMixedTaxReviewDraftHandler,
  e2eSeedPendingGroupInvitationHandler,
  e2eSeedTaxReviewDraftHandler,
  e2eSeedTaxSummaryConflictDraftHandler,
  e2eSeedUnallocatedTaxDraftHandler,
} from "./e2eSeedDraft";
import {
  cleanupSystemAdminMembershipHandler,
  seedSystemAdminMembershipHandler,
} from "./e2eSystemAdminMembership";
import {
  cleanupSystemAdminSearchHandler,
  seedSystemAdminSearchHandler,
} from "./e2eSystemAdminSearch";

type Handler = (ctx: ActionCtx, req: Request) => Promise<Response>;

type RouteCase = {
  path: string;
  handler: Handler;
  validBody: Record<string, unknown>;
  fixedUserBody?: Record<string, unknown>;
};

const E2E_USER_ID = "clerk|user_e2e";
const OTHER_USER_ID = "clerk|other";
const E2E_SECRET = "test-secret";
const MEMBERSHIP_PREFIX = "e2e-system-admin-291-matrix";
const SEARCH_PREFIX = "e2e-system-admin-504-matrix";

const originalEnvironment = {
  appEnv: process.env.APP_ENV,
  secret: process.env.E2E_CLEANUP_SECRET,
  userId: process.env.E2E_CLERK_USER_ID,
};

afterEach(() => {
  if (originalEnvironment.appEnv === undefined) delete process.env.APP_ENV;
  else process.env.APP_ENV = originalEnvironment.appEnv;
  if (originalEnvironment.secret === undefined) delete process.env.E2E_CLEANUP_SECRET;
  else process.env.E2E_CLEANUP_SECRET = originalEnvironment.secret;
  if (originalEnvironment.userId === undefined) delete process.env.E2E_CLERK_USER_ID;
  else process.env.E2E_CLERK_USER_ID = originalEnvironment.userId;
});

function configureEnvironment() {
  process.env.APP_ENV = "development";
  process.env.E2E_CLEANUP_SECRET = E2E_SECRET;
  process.env.E2E_CLERK_USER_ID = E2E_USER_ID;
}

function request(body: unknown, secret?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (secret !== undefined) headers["X-E2E-Cleanup-Secret"] = secret;
  return new Request("https://example.test/e2e", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function createActionCtx() {
  const runQuery = vi.fn().mockResolvedValue("group-e2e");
  const runMutation = vi.fn();
  return {
    ctx: {
      // 拒否漏れが起きたときに後段の mutation まで進むことを検出できるよう、
      // group解決自体は成功する文脈を用意する。
      runQuery,
      runMutation,
    } as unknown as ActionCtx,
    runQuery,
    runMutation,
  };
}

const fixtureBody = (prefix: string, actorUserId = E2E_USER_ID) => ({ actorUserId, prefix });
const seedUserBody = (userId = E2E_USER_ID) => ({ userId });

const routes: RouteCase[] = [
  {
    path: "/e2e/cleanup-auth-check",
    handler: e2eCleanupAuthCheckHandler as unknown as Handler,
    validBody: {},
  },
  {
    path: "/e2e/cleanup",
    handler: e2eCleanupHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
  {
    path: "/e2e/purge-orphans",
    handler: e2ePurgeOrphansHandler as unknown as Handler,
    validBody: {},
  },
  {
    path: "/e2e/seed-system-admin-membership",
    handler: seedSystemAdminMembershipHandler as unknown as Handler,
    validBody: fixtureBody(MEMBERSHIP_PREFIX),
    fixedUserBody: fixtureBody(MEMBERSHIP_PREFIX, OTHER_USER_ID),
  },
  {
    path: "/e2e/cleanup-system-admin-membership",
    handler: cleanupSystemAdminMembershipHandler as unknown as Handler,
    validBody: fixtureBody(MEMBERSHIP_PREFIX),
    fixedUserBody: fixtureBody(MEMBERSHIP_PREFIX, OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-system-admin-search",
    handler: seedSystemAdminSearchHandler as unknown as Handler,
    validBody: fixtureBody(SEARCH_PREFIX),
    fixedUserBody: fixtureBody(SEARCH_PREFIX, OTHER_USER_ID),
  },
  {
    path: "/e2e/cleanup-system-admin-search",
    handler: cleanupSystemAdminSearchHandler as unknown as Handler,
    validBody: fixtureBody(SEARCH_PREFIX),
    fixedUserBody: fixtureBody(SEARCH_PREFIX, OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-ai-expense-draft",
    handler: e2eSeedAiExpenseDraftHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-tax-review-draft",
    handler: e2eSeedTaxReviewDraftHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-mixed-tax-review-draft",
    handler: e2eSeedMixedTaxReviewDraftHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-tax-summary-conflict-draft",
    handler: e2eSeedTaxSummaryConflictDraftHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
  {
    path: "/e2e/seed-pending-group-invitation",
    handler: e2eSeedPendingGroupInvitationHandler as unknown as Handler,
    validBody: { ...seedUserBody(), invitationEmail: "invite@example.test" },
    fixedUserBody: { ...seedUserBody(OTHER_USER_ID), invitationEmail: "invite@example.test" },
  },
  {
    path: "/e2e/seed-unallocated-tax-draft",
    handler: e2eSeedUnallocatedTaxDraftHandler as unknown as Handler,
    validBody: seedUserBody(),
    fixedUserBody: seedUserBody(OTHER_USER_ID),
  },
];

const secretCases = routes.flatMap((route) => [
  { name: `${route.path}: secretなし`, route, secret: undefined },
  { name: `${route.path}: secret不正`, route, secret: "wrong-secret" },
]);
const fixedUserCases = routes.flatMap((route) =>
  route.fixedUserBody ? [{ name: `${route.path}: 固定E2Eユーザー以外`, route }] : [],
);

describe("E2E HTTP rejection matrix", () => {
  it("登録済みの13件のE2Eルートをmatrixに列挙する", () => {
    const httpSource = readFileSync(resolve(process.cwd(), "convex/http.ts"), "utf8");
    const registeredPaths = [...httpSource.matchAll(/path: "(\/e2e\/[^"]+)"/g)].map(
      (match) => match[1],
    );

    expect(registeredPaths).toHaveLength(13);
    expect(routes.map((route) => route.path)).toEqual(registeredPaths);
  });

  it.each(routes)(
    "$path: production相当では503で拒否し、内部query/mutationを呼ばない",
    async (route) => {
      configureEnvironment();
      process.env.APP_ENV = "production";
      const { ctx, runQuery, runMutation } = createActionCtx();

      const response = await route.handler(ctx, request(route.validBody, E2E_SECRET));

      expect(response.status).toBe(503);
      expect(runQuery).not.toHaveBeenCalled();
      expect(runMutation).not.toHaveBeenCalled();
    },
  );

  it.each(secretCases)(
    "$name: 401で拒否し、内部query/mutationを呼ばない",
    async ({ route, secret }) => {
      configureEnvironment();
      const { ctx, runQuery, runMutation } = createActionCtx();

      const response = await route.handler(ctx, request(route.validBody, secret));

      expect(response.status).toBe(401);
      expect(runQuery).not.toHaveBeenCalled();
      expect(runMutation).not.toHaveBeenCalled();
    },
  );

  it("固定主体のある11件をmatrixに列挙する", () => {
    expect(fixedUserCases).toHaveLength(11);
  });

  it.each(fixedUserCases)("$name: 403で拒否し、内部query/mutationを呼ばない", async ({ route }) => {
    configureEnvironment();
    const { ctx, runQuery, runMutation } = createActionCtx();

    const response = await route.handler(ctx, request(route.fixedUserBody, E2E_SECRET));

    expect(response.status).toBe(403);
    expect(runQuery).not.toHaveBeenCalled();
    expect(runMutation).not.toHaveBeenCalled();
  });
});
