import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { setSignOutState } from "./signOutState";
import { useSignOutWithState } from "./useSignOutWithState";

const { useClerkMock } = vi.hoisted(() => ({ useClerkMock: vi.fn() }));

vi.mock("@clerk/react", () => ({ useClerk: useClerkMock }));

beforeEach(() => {
  setSignOutState({ pending: false, error: "" });
  useClerkMock.mockReset();
});

it("ログアウト完了まで同じsignOutを二重実行しない", async () => {
  let finishSignOut: (() => void) | undefined;
  const signOut = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finishSignOut = resolve;
      }),
  );
  useClerkMock.mockReturnValue({ signOut });
  const { result } = renderHook(() => useSignOutWithState());

  let firstSignOut: Promise<void> | undefined;
  let secondSignOut: Promise<void> | undefined;
  act(() => {
    firstSignOut = result.current.executeSignOut();
    secondSignOut = result.current.executeSignOut();
  });

  expect(signOut).toHaveBeenCalledOnce();

  act(() => finishSignOut?.());
  await act(async () => {
    await firstSignOut;
    await secondSignOut;
  });
  expect(result.current.isSigningOut).toBe(false);
});
