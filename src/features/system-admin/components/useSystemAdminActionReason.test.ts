import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSystemAdminActionReason } from "./useSystemAdminActionReason";

type Props = { open: boolean; targetKey: string | null; suppressEmptyError?: boolean };

function setup(initial: Props) {
  return renderHook((props: Props) => useSystemAdminActionReason(props), {
    initialProps: initial,
  });
}

describe("useSystemAdminActionReason", () => {
  it("対象が変わる・開き直すと理由を初期化し、閉じただけでは消さない", () => {
    const { result, rerender } = setup({ open: true, targetKey: "a" });
    act(() => result.current.setReason("誤操作の訂正"));
    rerender({ open: true, targetKey: "b" });
    expect(result.current.reason).toBe("");

    act(() => result.current.setReason("再入力"));
    rerender({ open: false, targetKey: "b" });
    expect(result.current.reason).toBe("再入力");
    rerender({ open: true, targetKey: "b" });
    expect(result.current.reason).toBe("");
  });

  it("前後の空白を除いた理由で検証し、検証結果を返す", () => {
    const { result } = setup({ open: true, targetKey: "a" });
    act(() => result.current.setReason("  理由  "));
    expect(result.current.normalizedReason).toBe("理由");
    expect(result.current.reasonError).toBe("");
    expect(result.current.reasonResult).toEqual({ success: true, reason: "理由" });

    act(() => result.current.setReason("a".repeat(501)));
    expect(result.current.reasonError).not.toBe("");
    expect(result.current.reasonResult.success).toBe(false);
  });

  it("suppressEmptyError は未入力のエラー表示だけを止め、空白だけの入力と送信可否は変えない", () => {
    const shown = setup({ open: true, targetKey: "a" });
    expect(shown.result.current.reasonError).not.toBe("");

    const { result } = setup({ open: true, targetKey: "a", suppressEmptyError: true });
    expect(result.current.reasonError).toBe("");
    expect(result.current.reasonResult.success).toBe(false);
    act(() => result.current.setReason("   "));
    expect(result.current.reasonError).not.toBe("");
    expect(result.current.reasonResult.success).toBe(false);
  });
});
