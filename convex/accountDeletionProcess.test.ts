import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionCtx } from "./_generated/server";
import { processAccountDeletion } from "./accountDeletionActions";

const { clerkDeleteUser } = vi.hoisted(() => ({ clerkDeleteUser: vi.fn() }));
vi.mock("@clerk/backend", () => ({
  createClerkClient: () => ({ users: { deleteUser: clerkDeleteUser } }),
}));

const REQUEST_ID = "request-id";
const CLERK_USER_ID = "user_2process";

const originalEnv = {
  appEnv: process.env.APP_ENV,
  clerkSecretKey: process.env.CLERK_SECRET_KEY,
};

function restoreEnv(name: "APP_ENV" | "CLERK_SECRET_KEY", value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function setAppEnv(value: string | undefined) {
  restoreEnv("APP_ENV", value);
}

beforeEach(() => {
  clerkDeleteUser.mockReset();
  clerkDeleteUser.mockResolvedValue(undefined);
  process.env.CLERK_SECRET_KEY = "sk_test_dummy";
});

afterEach(() => {
  restoreEnv("APP_ENV", originalEnv.appEnv);
  restoreEnv("CLERK_SECRET_KEY", originalEnv.clerkSecretKey);
});

function createCtx() {
  const runQuery = vi.fn(async () => ({
    status: "deleting_identity",
    clerkUserId: CLERK_USER_ID,
  }));
  const runMutation = vi.fn(async (reference: never) => {
    const name = getFunctionName(reference);
    if (name === "accountDeletion:markDeletingIdentity") return true;
    if (name === "accountDeletion:markIdentityDeleted") return true;
    return undefined;
  });
  const ctx = { runQuery, runMutation } as unknown as ActionCtx;
  const mutationNames = () =>
    runMutation.mock.calls.map(([reference]) => getFunctionName(reference as never));
  return { ctx, mutationNames, runMutation };
}

async function runProcess(ctx: ActionCtx) {
  const registered = processAccountDeletion as unknown as {
    _handler: (ctx: ActionCtx, args: { requestId: string }) => Promise<void>;
  };
  await registered._handler(ctx, { requestId: REQUEST_ID });
}

describe("processAccountDeletion のAPP_ENV判定", () => {
  it.each([
    ["未設定", undefined],
    ["preview", "preview"],
    ["Production", "Production"],
  ])("APP_ENV が %s のときは Clerk 削除も完了扱いもせず再試行へ倒す", async (_label, appEnv) => {
    setAppEnv(appEnv);
    const { ctx, mutationNames, runMutation } = createCtx();

    await runProcess(ctx);

    expect(clerkDeleteUser).not.toHaveBeenCalled();
    expect(mutationNames()).toEqual([
      "accountDeletion:markDeletingIdentity",
      "accountDeletion:scheduleRetry",
    ]);
    const retryCall = runMutation.mock.calls.find(
      ([reference]) => getFunctionName(reference as never) === "accountDeletion:scheduleRetry",
    );
    expect(retryCall?.[1]).toMatchObject({
      requestId: REQUEST_ID,
      code: "identity_deletion_failed",
      finalization: false,
    });
  });

  it("development では Clerk 削除を飛ばして完了まで進む", async () => {
    setAppEnv("development");
    const { ctx, mutationNames } = createCtx();

    await runProcess(ctx);

    expect(clerkDeleteUser).not.toHaveBeenCalled();
    expect(mutationNames()).toEqual([
      "accountDeletion:markDeletingIdentity",
      "accountDeletion:markIdentityDeleted",
      "accountDeletion:finalizeAccountDeletion",
    ]);
  });

  it("production では Clerk のユーザーを削除してから完了まで進む", async () => {
    setAppEnv("production");
    const { ctx, mutationNames } = createCtx();

    await runProcess(ctx);

    expect(clerkDeleteUser).toHaveBeenCalledExactlyOnceWith(CLERK_USER_ID);
    expect(mutationNames()).toEqual([
      "accountDeletion:markDeletingIdentity",
      "accountDeletion:markIdentityDeleted",
      "accountDeletion:finalizeAccountDeletion",
    ]);
  });

  it("production で Clerk の設定が無いときは再試行へ倒す", async () => {
    setAppEnv("production");
    delete process.env.CLERK_SECRET_KEY;
    const { ctx, mutationNames } = createCtx();

    await runProcess(ctx);

    expect(clerkDeleteUser).not.toHaveBeenCalled();
    expect(mutationNames()).toEqual([
      "accountDeletion:markDeletingIdentity",
      "accountDeletion:scheduleRetry",
    ]);
  });
});
