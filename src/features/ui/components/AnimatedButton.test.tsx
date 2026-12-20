import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { focusVisibleOutlineSx } from "../focusVisibleSx";
import { AnimatedButton } from "./AnimatedButton";

function collectCssRulesForElement(element: HTMLElement) {
  const classSelectors = Array.from(element.classList).map((cls) => `.${cls}`);
  const matchedRules: string[] = [];
  const reducedMotionRules: string[] = [];

  for (const styleTag of document.querySelectorAll<HTMLStyleElement>("style[data-emotion]")) {
    const cssRules = styleTag.sheet?.cssRules;
    if (!cssRules) continue;
    for (const rule of Array.from(cssRules)) {
      const ruleText = rule.cssText;
      if (!classSelectors.some((selector) => ruleText.includes(selector))) continue;
      if (rule instanceof CSSMediaRule && rule.conditionText.includes("prefers-reduced-motion")) {
        reducedMotionRules.push(ruleText);
      } else {
        matchedRules.push(ruleText);
      }
    }
  }

  return { matchedRules, reducedMotionRules };
}

describe("AnimatedButton", () => {
  it("ラッパーdivなしでbutton要素を直接描画すること", () => {
    const { container } = render(<AnimatedButton>クリックして</AnimatedButton>);
    const button = screen.getByRole("button", { name: "クリックして" });

    expect(container.firstElementChild).toBe(button);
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

  it("loading時にローディング状態と無効化を表示すること", () => {
    render(<AnimatedButton loading>保存</AnimatedButton>);

    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("fullWidth時に正しいクラスを持つこと", () => {
    render(<AnimatedButton fullWidth>ボタン</AnimatedButton>);

    expect(screen.getByRole("button")).toHaveClass("MuiButton-fullWidth");
  });

  it("Tabキーでボタン本体にフォーカスが移り、Enter・Spaceで操作できること", async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();

    const { container } = render(
      <>
        <button type="button">前のボタン</button>
        <AnimatedButton onClick={handleClick}>保存する</AnimatedButton>
      </>,
    );

    const prevButton = screen.getByRole("button", { name: "前のボタン" });
    const saveButton = screen.getByRole("button", { name: "保存する" });

    expect(saveButton.parentElement).toBe(container);

    prevButton.focus();
    await user.tab();
    expect(saveButton).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(handleClick).toHaveBeenCalledTimes(2);
  });

  it("押下時の濃淡変化に--motion-duration-shortを使い、reduced-motionではtransitionを止めること", () => {
    render(<AnimatedButton>保存する</AnimatedButton>);

    const button = screen.getByRole("button", { name: "保存する" });
    const { matchedRules, reducedMotionRules } = collectCssRulesForElement(button);

    expect(matchedRules.some((rule) => rule.includes("var(--motion-duration-short)"))).toBe(true);
    expect(matchedRules.some((rule) => rule.includes("var(--motion-easing-standard)"))).toBe(true);
    expect(
      matchedRules.some(
        (rule) => rule.includes(":active:not(:disabled)") && rule.includes("opacity: 0.85"),
      ),
    ).toBe(true);
    expect(reducedMotionRules.some((rule) => rule.includes("transition: none"))).toBe(true);
  });

  it("呼び出し元が渡したsxを配列マージで維持すること", () => {
    render(
      <AnimatedButton sx={[focusVisibleOutlineSx, { letterSpacing: "0.02em" }]}>
        保存する
      </AnimatedButton>,
    );

    const button = screen.getByRole("button", { name: "保存する" });
    const { matchedRules } = collectCssRulesForElement(button);

    expect(
      matchedRules.some(
        (rule) => rule.includes(":focus-visible") && rule.includes("outline: 2px solid"),
      ),
    ).toBe(true);
    expect(matchedRules.some((rule) => rule.includes("letter-spacing: 0.02em"))).toBe(true);
  });
});
