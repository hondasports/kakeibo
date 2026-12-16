import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { AccountDeletionErrorBoundary } from "./AccountDeletionErrorBoundary";

describe("AccountDeletionErrorBoundary", () => {
  it("再試行で子を描画し直し、回復すれば内容が見える", async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let shouldThrow = true;
    function FlakyChild() {
      if (shouldThrow) {
        throw new Error("query failed");
      }
      return <div>回復した内容</div>;
    }

    const { container } = renderWithProviders(
      <AccountDeletionErrorBoundary>
        <FlakyChild />
      </AccountDeletionErrorBoundary>,
    );

    expect(
      screen.getByRole("heading", { name: "退会情報を読み込めませんでした" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/通信状況を確認して、もう一度お試しください/)).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".MuiAlert-root")).toBeNull();
    expect(container.querySelector(".MuiTouchRipple-root")).toBeNull();
    expect(container.querySelector("main")).not.toBeNull();

    shouldThrow = false;
    await user.click(screen.getByRole("button", { name: "もう一度試す" }));
    expect(screen.getByText("回復した内容")).toBeInTheDocument();

    consoleError.mockRestore();
  });

  it("mainの内側で使うときはmain要素を重ねない", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function ThrowingChild(): never {
      throw new Error("query failed");
    }

    const { container } = renderWithProviders(
      <AccountDeletionErrorBoundary component="div">
        <ThrowingChild />
      </AccountDeletionErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(container.querySelector("main")).toBeNull();

    consoleError.mockRestore();
  });
});
