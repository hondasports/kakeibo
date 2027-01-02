import "./ExpenseEntryFormTestMocks";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import { createIncomeEntryMock, categories } from "./ExpenseEntryFormTestMocks";

describe("ExpenseEntryForm（typeSwitch）", () => {
  describe("支出・収入切替", () => {
    it("支出・収入タブは内側にfocus-visibleの輪郭を持つ", () => {
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      expectFocusVisibleOutline(screen.getByRole("tab", { name: "支出" }), {
        outlineOffset: "-2px",
      });
      expectFocusVisibleOutline(screen.getByRole("tab", { name: "収入" }), {
        outlineOffset: "-2px",
      });
    });

    it("収入では支出専用項目を隠してカテゴリなしで保存する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.click(screen.getByRole("tab", { name: "収入" }));
      expect(screen.queryByLabelText("店舗名 / 支払先")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "画像を読み取る" })).not.toBeInTheDocument();
      expect(screen.queryByRole("listbox", { name: "カテゴリ候補" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "レシートを追加" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "カテゴリ別の内訳を追加" }),
      ).not.toBeInTheDocument();

      await user.type(screen.getByLabelText("金額"), "320000");
      await user.type(screen.getByLabelText("収入の内容・メモ"), "給与");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() =>
        expect(createIncomeEntryMock).toHaveBeenCalledWith({
          date: "2026-06-02",
          amountYen: 320000,
          title: "給与",
        }),
      );
    });

    it("収入の入力開始をonEditStartへ伝える", async () => {
      const user = userEvent.setup();
      const onEditStart = vi.fn();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
          onEditStart={onEditStart}
        />,
      );

      await user.click(screen.getByRole("tab", { name: "収入" }));
      await user.type(screen.getByLabelText("金額"), "1");

      expect(onEditStart).toHaveBeenCalled();
    });

    it("収入金額のカンマ区切りを正しく保存する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.click(screen.getByRole("tab", { name: "収入" }));
      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      await user.click(dayOptions.getByRole("option", { name: /6\/4/ }));
      await user.type(screen.getByLabelText("金額"), "320,000");
      await user.type(screen.getByLabelText("収入の内容・メモ"), "給与");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() =>
        expect(createIncomeEntryMock).toHaveBeenCalledWith({
          date: "2026-06-04",
          amountYen: 320000,
          title: "給与",
        }),
      );
      expect(await screen.findByText("収入を保存しました")).toBeInTheDocument();
      expect(screen.getByLabelText("金額")).toHaveValue("");
      expect(screen.getByLabelText("収入の内容・メモ")).toHaveValue("");
      expect(screen.getByRole("tab", { name: "収入" })).toHaveAttribute("aria-selected", "true");
      expect(dayOptions.getByRole("option", { name: /6\/4/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });

    it("種別を往復してもそれぞれの未保存入力を保持する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.click(screen.getByRole("tab", { name: "収入" }));
      await user.type(screen.getByLabelText("収入の内容・メモ"), "賞与");
      await user.click(screen.getByRole("tab", { name: "支出" }));
      expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スーパー北浜");
      await user.click(screen.getByRole("tab", { name: "収入" }));
      expect(screen.getByLabelText("収入の内容・メモ")).toHaveValue("賞与");
    });

    it("収入保存が失敗しても入力値を保持する", async () => {
      createIncomeEntryMock.mockRejectedValueOnce(new Error("network failed"));
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );
      await user.click(screen.getByRole("tab", { name: "収入" }));
      await user.type(screen.getByLabelText("金額"), "50000");
      await user.type(screen.getByLabelText("収入の内容・メモ"), "立替精算");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      expect(
        await screen.findByText("保存に失敗しました。もう一度お試しください。"),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("金額")).toHaveValue("50,000");
      expect(screen.getByLabelText("収入の内容・メモ")).toHaveValue("立替精算");
    });
  });
});
