import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaveFeedbackLine } from "./SaveFeedbackLine";

describe("SaveFeedbackLine", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("成功はSnackbarや塗りAlertではなくrole=statusの静かな1行で表示する", () => {
    const { container } = render(
      <SaveFeedbackLine
        autoHideDuration={3000}
        message="支出を保存しました"
        severity="success"
        onClose={() => {}}
        resetKey="save-1"
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("支出を保存しました");
    expect(status.closest(".MuiSnackbar-root")).toBeNull();
    expect(container.querySelector(".MuiSnackbar-root")).toBeNull();
    expect(container.querySelector(".MuiAlert-root")).toBeNull();
    expect(screen.getByRole("button", { name: "閉じる" })).toBeInTheDocument();
  });

  it("成功は指定時間が経つまで閉じず、経過後にonCloseを呼ぶ", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(
      <SaveFeedbackLine
        autoHideDuration={3000}
        message="収入を保存しました"
        severity="success"
        onClose={onClose}
        resetKey="save-1"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("resetKeyが変わると自動消去の計時をやり直す", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const { rerender } = render(
      <SaveFeedbackLine
        autoHideDuration={3000}
        message="支出を保存しました"
        severity="success"
        onClose={onClose}
        resetKey="save-1"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    rerender(
      <SaveFeedbackLine
        autoHideDuration={3000}
        message="支出を保存しました"
        severity="success"
        onClose={onClose}
        resetKey="save-2"
      />,
    );
    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("失敗は強いAlertのまま自動消去せず、閉じる操作だけで閉じられる", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(
      <SaveFeedbackLine
        autoHideDuration={3000}
        message="保存の取り消しに失敗しました。支出は残っています。"
        severity="error"
        onClose={onClose}
        resetKey="error-1"
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("保存の取り消しに失敗しました。支出は残っています。");
    expect(alert).toHaveClass("MuiAlert-outlined");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("成功の1行に追加操作を同じ行へ表示できる", () => {
    render(
      <SaveFeedbackLine
        action={<button type="button">元に戻す</button>}
        autoHideDuration={6000}
        message="スーパー北浜 2,000円を保存しました"
        severity="success"
        onClose={() => {}}
        resetKey="save-1"
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("スーパー北浜 2,000円を保存しました");
    expect(screen.getByRole("button", { name: "元に戻す" }).closest('[role="status"]')).toBe(
      status,
    );
  });
});
