import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectDocumentCssText,
  expectFocusVisibleOutline,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { useIncomeEntry } from "../hooks/useIncomeEntry";
import { IncomeEntryForm } from "./IncomeEntryForm";

const { createIncomeEntry } = vi.hoisted(() => ({ createIncomeEntry: vi.fn() }));
vi.mock("convex/react", () => ({ useMutation: () => createIncomeEntry }));

function Form() {
  const income = useIncomeEntry("2026-06-02");
  return (
    <IncomeEntryForm
      {...income}
      date="2026-06-02"
      setDate={vi.fn()}
      weekStartDate="2026-06-02"
      weekEndDate="2026-06-08"
    />
  );
}

function expectInDocumentOrder(earlier: Element, later: Element) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

describe("IncomeEntryForm", () => {
  beforeEach(() => {
    createIncomeEntry.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("収入では金額を先に、内容と日付を後に並べる", () => {
    render(<Form />);

    const amount = screen.getByLabelText("金額");
    const title = screen.getByLabelText("収入の内容・メモ");
    const dateListbox = screen.getByRole("listbox", { name: "週内の日付候補" });

    expectInDocumentOrder(amount, title);
    expectInDocumentOrder(title, dateListbox);
    expect(title.closest(".MuiInputBase-root")).toHaveClass("MuiInputBase-sizeSmall");
  });

  it("収入の金額を大きな太字で表示する", () => {
    render(<Form />);

    const amountRoot = screen.getByLabelText("金額").closest(".MuiInputBase-root");
    expect(amountRoot).not.toBeNull();
    expect(findEmotionClassName(amountRoot as Element, "font-size:\\s*1\\.75rem")).toBeDefined();
    expect(findEmotionClassName(amountRoot as Element, "font-weight:\\s*700")).toBeDefined();
  });

  it.each([
    ["-100", "100", 100],
    ["1.5", "15", 15],
    ["320,000", "320,000", 320000],
    ["9,999,999", "9,999,999", 9999999],
  ])("入力 %s を表示 %s と同じ金額で保存する", async (input, display, amountYen) => {
    render(<Form />);
    fireEvent.change(screen.getByLabelText("金額"), { target: { value: input } });
    expect(screen.getByLabelText("金額")).toHaveValue(display);
    fireEvent.change(screen.getByLabelText("収入の内容・メモ"), {
      target: { value: `  ${"給".repeat(100)}  ` },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    await waitFor(() =>
      expect(createIncomeEntry).toHaveBeenCalledWith({
        date: "2026-06-02",
        amountYen,
        title: "給".repeat(100),
      }),
    );
    expect(screen.getByLabelText("金額")).toHaveValue("");
    expect(screen.getByLabelText("収入の内容・メモ")).toHaveValue("");
  });

  it("保存成功時は保存ボタンの近くに静かな1行を出し、3秒で消える", async () => {
    vi.useFakeTimers();
    render(<Form />);
    fireEvent.change(screen.getByLabelText("金額"), { target: { value: "320000" } });
    fireEvent.change(screen.getByLabelText("収入の内容・メモ"), { target: { value: "給与" } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    await act(async () => {});

    const feedback = screen.getByRole("status");
    expect(feedback).toHaveTextContent("収入を保存しました");
    expect(feedback.closest(".MuiSnackbar-root")).toBeNull();
    expect(feedback.querySelector(".MuiAlert-root")).toBeNull();
    const saveButton = screen.getByRole("button", { name: "保存する" });
    expect(
      feedback.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(screen.getByRole("status")).toHaveTextContent("収入を保存しました");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText("収入を保存しました")).not.toBeInTheDocument();
  });

  it.each([
    ["", "給与", "金額", "金額を入れると保存できます"],
    ["0", "給与", "金額", "金額は 1 円から入れられます"],
    ["10000000", "給与", "金額", "金額は 9,999,999 円まで入れられます"],
    ["100", "   ", "収入の内容・メモ", "内容を入れると保存できます"],
    ["100", "給".repeat(101), "収入の内容・メモ", "内容は 100 文字まで入れられます"],
  ])("金額 %s・内容の不正を該当欄で示して送信しない", (amount, title, field, message) => {
    render(<Form />);
    fireEvent.change(screen.getByLabelText("金額"), { target: { value: amount } });
    fireEvent.change(screen.getByLabelText("収入の内容・メモ"), { target: { value: title } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(screen.getByLabelText(field)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(createIncomeEntry).not.toHaveBeenCalled();
  });

  it("「保存する」は900px未満で画面下部に固定し、900px以上では固定しない", () => {
    render(<Form />);
    const button = screen.getByRole("button", { name: "保存する" });
    const bar = button.parentElement;
    expect(bar).not.toBeNull();

    const className = findEmotionClassName(bar!, "position:[^;}]*sticky");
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

  it("保存ボタンはfocus-visibleの輪郭を持つ", () => {
    render(<Form />);

    expectFocusVisibleOutline(screen.getByRole("button", { name: "保存する" }));
  });
});
