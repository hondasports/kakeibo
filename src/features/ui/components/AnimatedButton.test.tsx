import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnimatedButton } from "./AnimatedButton";

const { motionDivPropsMock, useReducedMotionMock } = vi.hoisted(() => ({
  motionDivPropsMock: vi.fn(),
  useReducedMotionMock: vi.fn(),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      tabIndex,
      ...props
    }: { children?: ReactNode; tabIndex?: number } & Record<string, unknown>) => {
      motionDivPropsMock(props);
      return <div tabIndex={tabIndex}>{children}</div>;
    },
  },
  useReducedMotion: () => useReducedMotionMock(),
}));

describe("AnimatedButton", () => {
  beforeEach(() => {
    motionDivPropsMock.mockReset();
    useReducedMotionMock.mockReset();
    useReducedMotionMock.mockReturnValue(false);
  });

  it("子要素をレンダリングすること", () => {
    render(<AnimatedButton>クリックして</AnimatedButton>);

    expect(screen.getByText("クリックして")).toBeInTheDocument();
  });

  it("クリック時にonClickハンドラを呼び出すこと", async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();

    render(<AnimatedButton onClick={handleClick}>クリック</AnimatedButton>);

    await user.click(screen.getByRole("button"));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it("disabled時にクリックを無効化すること", () => {
    const handleClick = vi.fn();

    render(
      <AnimatedButton disabled onClick={handleClick}>
        無効
      </AnimatedButton>,
    );

    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("disabled");
  });

  it("loading時にローディング状態を表示すること", () => {
    render(<AnimatedButton loading>保存</AnimatedButton>);

    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });

  it("fullWidth時に正しいクラスを持つこと", () => {
    render(<AnimatedButton fullWidth>ボタン</AnimatedButton>);

    expect(screen.getByRole("button")).toHaveClass("MuiButton-fullWidth");
  });

  it("Tabキーでラッパーdivに止まらずボタン本体にフォーカスが移り、Enter・Spaceで操作できること", async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();

    render(
      <>
        <button type="button">前のボタン</button>
        <AnimatedButton onClick={handleClick}>保存する</AnimatedButton>
      </>,
    );

    const prevButton = screen.getByRole("button", { name: "前のボタン" });
    const saveButton = screen.getByRole("button", { name: "保存する" });
    const wrapper = saveButton.parentElement;

    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveAttribute("tabindex", "-1");

    prevButton.focus();
    await user.tab();
    expect(saveButton).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(handleClick).toHaveBeenCalledTimes(2);
  });

  it("通常時はtap・hoverのアニメーションを有効にすること", () => {
    render(<AnimatedButton>保存する</AnimatedButton>);

    expect(motionDivPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ whileHover: "hover", whileTap: "tap" }),
    );
  });

  it("prefers-reduced-motionではtap・hoverのアニメーションを無効にすること", () => {
    useReducedMotionMock.mockReturnValue(true);

    render(<AnimatedButton>保存する</AnimatedButton>);

    expect(motionDivPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ whileHover: undefined, whileTap: undefined }),
    );
  });
});
