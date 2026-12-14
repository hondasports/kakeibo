import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { AppErrorBoundary } from "./AppErrorBoundary";

function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("test render error");
  }
  return <div>正常表示</div>;
}

describe("AppErrorBoundary", () => {
  it("子コンポーネントが正常ならそのまま表示する", () => {
    renderWithProviders(
      <AppErrorBoundary>
        <ThrowingChild shouldThrow={false} />
      </AppErrorBoundary>,
    );

    expect(screen.getByText("正常表示")).toBeInTheDocument();
  });

  it("予期しない例外時にエラー画面を表示する", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { container } = renderWithProviders(
      <AppErrorBoundary>
        <ThrowingChild shouldThrow />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("エラーが発生しています")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "画面をうまく表示できませんでした" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /再読み込みで直ることがあります。直らないときは、時間をおいてもう一度お試しください。/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button", { name: "ホームへ戻る" })).not.toBeInTheDocument();
    expect(container.querySelectorAll(".MuiButton-root")).toHaveLength(1);
  });

  it("再読み込みボタンでページをリロードする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadMock },
    });

    const user = userEvent.setup();
    renderWithProviders(
      <AppErrorBoundary>
        <ThrowingChild shouldThrow />
      </AppErrorBoundary>,
    );

    await user.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(reloadMock).toHaveBeenCalled();
  });
});
