import { screen } from "@testing-library/react";
import {
  collectDocumentCssText,
  expectFocusVisibleOutline,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { describe, expect, it } from "vitest";
import { ExpenseFormActions } from "./ExpenseFormActions";

function renderActions() {
  return renderWithProviders(
    <ExpenseFormActions
      isMultiMode={false}
      isOverExceeded={false}
      isSubmitting={false}
      isUndoInProgress={false}
      onEnterMultiMode={() => {}}
    />,
  );
}

describe("ExpenseFormActions", () => {
  it("保存ボタン行は900px未満でsticky、900px以上でstaticになる", () => {
    const { container } = renderActions();
    const stack = container.firstElementChild;
    expect(stack).not.toBeNull();

    const className = findEmotionClassName(stack!, "position:[^;}]*sticky");
    expect(className).toBeTruthy();

    const css = collectDocumentCssText();
    const mediaRule = (query: string, declarations: string) =>
      mediaMinWidthRule(className!, query, declarations);

    expect(css).toMatch(mediaRule("0px", "bottom:\\s*calc\\("));
    expect(css).toMatch(mediaRule("0px", "position:[^;}]*sticky"));
    expect(css).toMatch(mediaRule("900px", "position:\\s*static"));
    expect(css).toMatch(mediaRule("900px", "bottom:\\s*auto"));
    expect(css).not.toMatch(mediaRule("600px", "position:"));
  });

  it("内訳追加と保存ボタンはfocus-visibleの輪郭を持つ", () => {
    renderActions();

    expectFocusVisibleOutline(screen.getByRole("button", { name: "カテゴリ別の内訳を追加" }));
    expectFocusVisibleOutline(screen.getByRole("button", { name: "保存する" }));
  });
});
