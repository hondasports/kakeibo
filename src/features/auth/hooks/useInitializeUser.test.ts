import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useInitializeUser } from "./useInitializeUser";

const { query, upsertUser, seedDefaultCategories, clerkAuth, convexAuth } = vi.hoisted(() => ({
  query: vi.fn(),
  upsertUser: vi.fn(),
  seedDefaultCategories: vi.fn(),
  clerkAuth: { isSignedIn: false },
  convexAuth: { isAuthenticated: true },
}));
vi.mock("@clerk/react", () => ({ useAuth: () => clerkAuth }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => convexAuth,
  useQuery: query,
  useMutation: (reference: string) => {
    const mutations: Record<string, typeof upsertUser> = {
      upsert: upsertUser,
      seed: seedDefaultCategories,
    };
    const mutation = mutations[reference];
    if (mutation === undefined) {
      throw new Error(`unexpected mutation reference: ${reference}`);
    }
    return mutation;
  },
}));
vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    groups: { queries: { getMyGroup: "group" } },
    users: { mutations: { upsertUser: "upsert" } },
    categories: { mutations: { seedDefaultCategories: "seed" } },
  },
}));

let currentGroup: { _id: string } | null | undefined;

beforeEach(() => {
  clerkAuth.isSignedIn = false;
  convexAuth.isAuthenticated = true;
  currentGroup = undefined;
  query.mockReset();
  // 購読を止めていても group を返し続け、呼び出し側の認証ガードだけを試す
  query.mockImplementation(() => currentGroup);
  upsertUser.mockReset();
  upsertUser.mockResolvedValue(undefined);
  seedDefaultCategories.mockReset();
  seedDefaultCategories.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("Clerkログアウト後はConvexの認証状態が残っていても購読と初期化を止める", () => {
  currentGroup = { _id: "g1" };
  renderHook(() => useInitializeUser());
  expect(query).toHaveBeenCalledWith("group", "skip");
  expect(upsertUser).not.toHaveBeenCalled();
  expect(seedDefaultCategories).not.toHaveBeenCalled();
});

it("初期化失敗後に認証が戻ると自動再実行が走り、成功でエラーが解除される", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  clerkAuth.isSignedIn = true;
  upsertUser.mockRejectedValueOnce(new Error("upsert failed"));
  const { result, rerender } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(result.current.initializationError).toBe(true));

  // Convexの認証が false → true に戻ると effect が再実行される
  convexAuth.isAuthenticated = false;
  rerender();
  convexAuth.isAuthenticated = true;
  rerender();

  await waitFor(() => expect(result.current.initializationError).toBe(false));
  expect(upsertUser).toHaveBeenCalledTimes(2);
});

it("retryInitialization で再試行して成功すればエラーが解除される", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  clerkAuth.isSignedIn = true;
  upsertUser.mockRejectedValueOnce(new Error("upsert failed"));
  const { result } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(result.current.initializationError).toBe(true));

  act(() => result.current.retryInitialization());

  await waitFor(() => expect(result.current.initializationError).toBe(false));
  expect(upsertUser).toHaveBeenCalledTimes(2);
});

it("グループが決まったら seedDefaultCategories を1回呼び、同じグループでは呼び直さない", async () => {
  clerkAuth.isSignedIn = true;
  currentGroup = { _id: "g1" };
  const { rerender } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(seedDefaultCategories).toHaveBeenCalledTimes(1));

  // 同じグループの新しいオブジェクトで再描画しても effect は再実行されるが、seed は呼ばない
  currentGroup = { _id: "g1" };
  rerender();
  rerender();

  expect(seedDefaultCategories).toHaveBeenCalledTimes(1);
});

it("グループが未解決・グループなしの間は seedDefaultCategories を呼ばない", async () => {
  clerkAuth.isSignedIn = true;
  const { rerender } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(upsertUser).toHaveBeenCalledTimes(1));
  expect(seedDefaultCategories).not.toHaveBeenCalled();

  currentGroup = null;
  rerender();
  expect(seedDefaultCategories).not.toHaveBeenCalled();
});

it("Convex認証が未確立なら、グループが見えても seedDefaultCategories を呼ばない", () => {
  clerkAuth.isSignedIn = true;
  convexAuth.isAuthenticated = false;
  currentGroup = { _id: "g1" };
  renderHook(() => useInitializeUser());
  expect(seedDefaultCategories).not.toHaveBeenCalled();
});

it("別のグループに切り替わったら、そのグループにも seedDefaultCategories を呼ぶ", async () => {
  clerkAuth.isSignedIn = true;
  currentGroup = { _id: "g1" };
  const { rerender } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(seedDefaultCategories).toHaveBeenCalledTimes(1));

  currentGroup = { _id: "g2" };
  rerender();

  await waitFor(() => expect(seedDefaultCategories).toHaveBeenCalledTimes(2));
});

it("seed が失敗しても初期化は止めず、同じグループで次の描画から再試行できる", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  clerkAuth.isSignedIn = true;
  currentGroup = { _id: "g1" };
  seedDefaultCategories.mockRejectedValueOnce(new Error("seed failed"));
  const { result, rerender } = renderHook(() => useInitializeUser());
  await waitFor(() => expect(consoleError).toHaveBeenCalled());
  expect(seedDefaultCategories).toHaveBeenCalledTimes(1);
  expect(result.current.initializationError).toBe(false);

  currentGroup = { _id: "g1" };
  rerender();

  await waitFor(() => expect(seedDefaultCategories).toHaveBeenCalledTimes(2));
});
