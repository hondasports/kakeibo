import "./ExpenseEntryFormTestMocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import { createExpenseEntriesMock, categories } from "./ExpenseEntryFormTestMocks";

describe("ExpenseEntryForm（single）", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("単一支出項目モード（デフォルト）", () => {
    it("初期状態で単一モードのフォームが表示される", () => {
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );
      expect(screen.getByLabelText("合計金額")).toBeVisible();
      expect(screen.getByLabelText("店舗名 / 支払先")).toBeVisible();
      const days = screen.getByRole("listbox", { name: "週内の日付候補" });
      expect(days).toBeVisible();
      expect(within(days).getAllByRole("option")).toHaveLength(7);
      const options = screen.getByRole("listbox", { name: "カテゴリ候補" });
      expect(options).toBeVisible();
      expect(within(options).getAllByRole("option")).toHaveLength(categories.length);
      expect(screen.getByRole("button", { name: "保存して次へ" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "カテゴリ別の内訳を追加" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /食費/ })).toHaveAttribute("aria-selected", "true");
    });

    it("支出ワークベンチをcontainer queryの幅コンテナで包む", () => {
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      expect(
        document.querySelector(".input-workbench-container > .input-workbench--expense"),
      ).not.toBeNull();
    });

    it("表示週に今日が含まれるとき、日付の初期選択は今日になる", () => {
      // JST 2026-06-04（木）。週は 6/2〜6/8
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-04T03:00:00Z"));
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );
      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      expect(dayOptions.getByRole("option", { selected: true })).toHaveAccessibleName(/6\/4/);
    });

    it("表示週に今日が含まれないとき、日付の初期選択は週初日になる", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-04T03:00:00Z"));
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-05-26"
          weekEndDate="2026-06-01"
          categories={categories}
        />,
      );
      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      expect(dayOptions.getByRole("option", { selected: true })).toHaveAccessibleName(/5\/26/);
    });

    it("店舗名・金額・カテゴリを入力して単一項目を保存できる", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "4280");
      // 食費はデフォルト選択済みのため "食費 選択中" として取得
      await user.click(screen.getByRole("option", { name: /食費/ }));
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      await waitFor(() => {
        expect(createExpenseEntriesMock).toHaveBeenCalledWith(
          expect.objectContaining({
            date: "2026-06-02",
            items: [
              expect.objectContaining({
                categoryId: "cat-food",
                amountYen: 4280,
                title: "スーパー北浜",
              }),
            ],
          }),
        );
      });
    });

    it("店舗名が空の場合、保存せずエラーを表示する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("合計金額"), "1000");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(await screen.findByText("店舗名 / 支払先は必須です")).toBeInTheDocument();
    });

    it("金額が空の場合、保存せずエラーを表示する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(await screen.findByText("金額は必須です")).toBeInTheDocument();
    });

    it("合計金額は数字以外を除去し、3桁カンマ区切りで表示する", () => {
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const amountInput = screen.getByLabelText("合計金額");
      expect(amountInput).toHaveAttribute("inputmode", "numeric");

      // userEvent.type は整形後のカンマ位置をまたいで打鍵するため、change で一括入力する
      fireEvent.change(amountInput, { target: { value: "abc" } });
      expect(amountInput).toHaveValue("");

      fireEvent.change(amountInput, { target: { value: "1234567" } });
      expect(amountInput).toHaveValue("1,234,567");
    });

    it("保存成功後、店舗名・金額をクリアして次の入力へ進める", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("option", { name: /食費/ }));
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      await waitFor(() => {
        expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("");
        expect(screen.getByRole("option", { name: /食費/ })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        // 金額はクリア後に "" になる
        const amountInput = screen.getByLabelText("合計金額") as HTMLInputElement;
        expect(amountInput.value).toBe("");
      });
    });

    it("保存後、次の入力には前回選択したカテゴリが引き継がれる", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(
        within(screen.getByRole("listbox", { name: "カテゴリ候補" })).getByRole("option", {
          name: /日用品/,
        }),
      );
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      await waitFor(() => {
        expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("");
      });
      const categoryOptions = within(screen.getByRole("listbox", { name: "カテゴリ候補" }));
      expect(categoryOptions.getByRole("option", { name: /日用品/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(categoryOptions.getByRole("option", { name: /食費/ })).toHaveAttribute(
        "aria-selected",
        "false",
      );
    });

    it("保存失敗時はフォーム上部のAlertだけにエラーを出し、入力内容を保持する", async () => {
      createExpenseEntriesMock.mockRejectedValueOnce(new Error("保存に失敗しました"));
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      // 同じメッセージがAlertとSnackbarに二重表示されない
      await waitFor(() => {
        expect(screen.getAllByText("保存に失敗しました")).toHaveLength(1);
      });
      expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スーパー北浜");
      expect(screen.getByLabelText("合計金額")).toHaveValue("2,000");
    });

    it("保存成功時はSnackbarで通知する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      expect(await screen.findByText("支出項目を保存しました")).toBeInTheDocument();
    });

    it("500文字を超えるメモは保存せずエラーを表示する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "あ".repeat(501) } });
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      expect(await screen.findByText("メモは 500 文字以内です")).toBeInTheDocument();
      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スーパー北浜");
    });

    it("初期表示では「店舗名 / 支払先」に自動フォーカスしない", () => {
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      expect(screen.getByLabelText("店舗名 / 支払先")).not.toHaveFocus();
    });

    it("合計金額でEnterを押して保存に成功すると、「店舗名 / 支払先」にフォーカスが戻る", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const shopNameInput = screen.getByLabelText("店舗名 / 支払先");
      const amountInput = screen.getByLabelText("合計金額");
      await user.type(shopNameInput, "スーパー北浜");
      await user.type(amountInput, "2000{Enter}");

      await waitFor(() => {
        expect(shopNameInput).toHaveValue("");
        expect(shopNameInput).toHaveFocus();
      });
    });

    it("「保存して次へ」をクリックして保存に成功すると、「店舗名 / 支払先」にフォーカスが戻る", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const shopNameInput = screen.getByLabelText("店舗名 / 支払先");
      await user.type(shopNameInput, "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      await waitFor(() => {
        expect(shopNameInput).toHaveValue("");
        expect(shopNameInput).toHaveFocus();
      });
    });

    it("保存失敗時は「店舗名 / 支払先」へフォーカスを移さない", async () => {
      createExpenseEntriesMock.mockRejectedValueOnce(new Error("保存に失敗しました"));
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const shopNameInput = screen.getByLabelText("店舗名 / 支払先");
      const amountInput = screen.getByLabelText("合計金額");
      await user.type(shopNameInput, "スーパー北浜");
      await user.type(amountInput, "2000{Enter}");

      await waitFor(() => {
        expect(screen.getByText("保存に失敗しました")).toBeInTheDocument();
      });
      expect(shopNameInput).toHaveValue("スーパー北浜");
      expect(shopNameInput).not.toHaveFocus();
    });

    it("保存後に収入タブへ切り替えて支出タブへ戻したとき、「店舗名 / 支払先」へ自動フォーカスしない", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存して次へ" }));

      await waitFor(() => {
        expect(screen.getByLabelText("店舗名 / 支払先")).toHaveFocus();
      });

      await user.click(screen.getByRole("tab", { name: "収入" }));
      await user.click(screen.getByRole("tab", { name: "支出" }));

      expect(screen.getByLabelText("店舗名 / 支払先")).not.toHaveFocus();
    });
  });
});
