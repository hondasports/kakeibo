import "./ExpenseEntryFormTestMocks";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { expectFocusVisibleOutline, findEmotionClassName } from "../../../test/cssText";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import {
  createExpenseEntriesMock,
  deleteExpenseEntryMock,
  categories,
} from "./ExpenseEntryFormTestMocks";

function stubReducedMotion() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  );
}

function renderSingleExpenseEntryForm(
  extraProps: Partial<ComponentProps<typeof ExpenseEntryForm>> = {},
) {
  renderWithProviders(
    <ExpenseEntryForm
      weekStartDate="2026-06-02"
      weekEndDate="2026-06-08"
      categories={categories}
      {...extraProps}
      todayDate={extraProps.todayDate ?? "2026-06-02"}
    />,
  );
}

function expectInDocumentOrder(earlier: Element, later: Element) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

function submitSingleExpenseEntry(shopName: string, amount: string) {
  fireEvent.change(screen.getByLabelText("店舗名 / 支払先"), { target: { value: shopName } });
  fireEvent.change(screen.getByLabelText("合計金額"), { target: { value: amount } });
  const form = screen.getByRole("button", { name: "保存する" }).closest("form");
  expect(form).not.toBeNull();
  fireEvent.submit(form as HTMLFormElement);
}

async function flushSingleExpenseEntrySave() {
  await act(async () => {});
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function mockPendingDelete() {
  const deferred = createDeferred<null>();
  deleteExpenseEntryMock.mockReturnValueOnce(deferred.promise);
  return deferred;
}

async function saveAndStartPendingUndo() {
  submitSingleExpenseEntry("1件目の店", "1000");
  await flushSingleExpenseEntrySave();
  const undoButton = await screen.findByRole("button", { name: "元に戻す" });
  fireEvent.click(undoButton);
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "元に戻す" })).toBeDisabled();
  });
}

describe("ExpenseEntryForm（single）", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("単一支出項目モード（デフォルト）", () => {
    it("初期状態で単一モードのフォームが表示される", () => {
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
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
      expect(screen.getByRole("button", { name: "保存する" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "カテゴリ別の内訳を追加" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /食費/ })).toHaveAttribute("aria-selected", "true");
    });

    it("お気に入り操作ボタンはfocus-visibleの輪郭を持つ", () => {
      renderSingleExpenseEntryForm();

      expectFocusVisibleOutline(screen.getByRole("button", { name: "お気に入りから入力" }));
      expectFocusVisibleOutline(screen.getByRole("button", { name: "お気に入りに保存" }));
    });

    it("支出ワークベンチをcontainer queryの幅コンテナで包む", () => {
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      expect(
        document.querySelector(".input-workbench-container > .input-workbench--expense"),
      ).not.toBeNull();
    });

    it("単一支出では金額・カテゴリを先に、店舗・メモ・日付を後に並べる", () => {
      renderSingleExpenseEntryForm();

      const amount = screen.getByLabelText("合計金額");
      const categoriesListbox = screen.getByRole("listbox", { name: "カテゴリ候補" });
      const shop = screen.getByLabelText("店舗名 / 支払先");
      const dateListbox = screen.getByRole("listbox", { name: "週内の日付候補" });
      const memo = screen.getByLabelText("メモ");

      expectInDocumentOrder(amount, categoriesListbox);
      expectInDocumentOrder(categoriesListbox, shop);
      expectInDocumentOrder(shop, memo);
      expectInDocumentOrder(memo, dateListbox);
      expect(shop.closest(".MuiInputBase-root")).toHaveClass("MuiInputBase-sizeSmall");
      expect(memo.closest(".MuiInputBase-root")).toHaveClass("MuiInputBase-sizeSmall");
    });

    it("合計金額を大きな太字で表示する", () => {
      renderSingleExpenseEntryForm();

      const amountRoot = screen.getByLabelText("合計金額").closest(".MuiInputBase-root");
      expect(amountRoot).not.toBeNull();
      expect(findEmotionClassName(amountRoot as Element, "font-size:\\s*1\\.75rem")).toBeDefined();
      expect(findEmotionClassName(amountRoot as Element, "font-weight:\\s*700")).toBeDefined();
    });

    it("表示週に今日が含まれるとき、日付の初期選択は今日になる", () => {
      // JST 2026-06-04（木）。週は 6/2〜6/8
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-04T03:00:00Z"));
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-04"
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
          todayDate="2026-06-04"
          weekStartDate="2026-05-26"
          weekEndDate="2026-06-01"
          categories={categories}
        />,
      );
      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      expect(dayOptions.getByRole("option", { selected: true })).toHaveAccessibleName(/5\/26/);
    });

    it("入力対象日の初期値と変更をonDateChangeへ伝える", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-04T03:00:00Z"));
      const onDateChange = vi.fn();
      const onEditStart = vi.fn();
      renderSingleExpenseEntryForm({ todayDate: "2026-06-04", onDateChange, onEditStart });

      expect(onDateChange).toHaveBeenLastCalledWith("2026-06-04");
      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      fireEvent.click(dayOptions.getByRole("option", { name: /6\/3/ }));
      expect(onDateChange).toHaveBeenLastCalledWith("2026-06-03");
      expect(onEditStart).toHaveBeenCalled();
    });

    it("店舗名・金額・カテゴリを入力して単一項目を保存できる", async () => {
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
      await user.type(screen.getByLabelText("合計金額"), "4280");
      // 食費はデフォルト選択済みのため "食費 選択中" として取得
      await user.click(screen.getByRole("option", { name: /食費/ }));
      await user.click(screen.getByRole("button", { name: "保存する" }));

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

    it("保存した日をonSavedへ伝え、保存後のリセットではonEditStartを呼ばない", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-04T03:00:00Z"));
      const onSaved = vi.fn();
      const onEditStart = vi.fn();
      renderSingleExpenseEntryForm({ todayDate: "2026-06-04", onSaved, onEditStart });

      fireEvent.change(screen.getByLabelText("店舗名 / 支払先"), {
        target: { value: "スーパー北浜" },
      });
      fireEvent.change(screen.getByLabelText("合計金額"), { target: { value: "4280" } });
      expect(onEditStart).toHaveBeenCalled();
      onEditStart.mockClear();

      const form = screen.getByRole("button", { name: "保存する" }).closest("form");
      expect(form).not.toBeNull();
      fireEvent.submit(form as HTMLFormElement);
      await flushSingleExpenseEntrySave();

      expect(onSaved).toHaveBeenCalledWith({ date: "2026-06-04" });
      expect(onEditStart).not.toHaveBeenCalled();
    });

    it("Undoが成功したことをonUndoSuccessへ伝える", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["expense-1"]);
      const onUndoSuccess = vi.fn();
      renderSingleExpenseEntryForm({ onUndoSuccess });

      submitSingleExpenseEntry("1件目の店", "1000");
      await flushSingleExpenseEntrySave();
      fireEvent.click(await screen.findByRole("button", { name: "元に戻す" }));
      await flushSingleExpenseEntrySave();

      expect(onUndoSuccess).toHaveBeenCalledOnce();
    });

    it("店舗名が空の場合、保存せずエラーを表示する", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("合計金額"), "1000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(await screen.findByText("店舗名 / 支払先を入れると保存できます")).toBeInTheDocument();
    });

    it("金額が空の場合、保存せずエラーを表示する", async () => {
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
      await user.click(screen.getByRole("button", { name: "保存する" }));

      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(await screen.findByText("金額を入れると保存できます")).toBeInTheDocument();
    });

    it("合計金額は数字以外を除去し、3桁カンマ区切りで表示する", () => {
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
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

    it("保存成功後、店舗名・金額・メモをクリアし、日付とカテゴリを残す", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
      await user.click(dayOptions.getByRole("option", { name: /6\/3/ }));
      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.type(screen.getByLabelText("メモ"), "週末まとめ買い");
      await user.click(screen.getByRole("option", { name: /食費/ }));
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() => {
        expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("");
        expect(screen.getByLabelText("合計金額")).toHaveValue("");
        expect(screen.getByLabelText("メモ")).toHaveValue("");
        expect(dayOptions.getByRole("option", { name: /6\/3/ })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        expect(screen.getByRole("option", { name: /食費/ })).toHaveAttribute(
          "aria-selected",
          "true",
        );
      });
    });

    it("保存後も前回選択したカテゴリが残る", async () => {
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(
        within(screen.getByRole("listbox", { name: "カテゴリ候補" })).getByRole("option", {
          name: /日用品/,
        }),
      );
      await user.click(screen.getByRole("button", { name: "保存する" }));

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
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      // 同じメッセージがAlertとSnackbarに二重表示されない
      await waitFor(() => {
        expect(screen.getAllByText("保存に失敗しました")).toHaveLength(1);
      });
      expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スーパー北浜");
      expect(screen.getByLabelText("合計金額")).toHaveValue("2,000");
    });

    it("保存成功時はSnackbarに店舗名・金額と「元に戻す」を表示する", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      expect(await screen.findByText("スーパー北浜 2,000円を保存しました")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "元に戻す" })).toBeInTheDocument();
    });

    it("保存成功通知の元に戻す・閉じるボタンはfocus-visibleの輪郭を持つ", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("スーパー北浜", "2000");
      await flushSingleExpenseEntrySave();

      const alert = await screen.findByRole("alert");
      expectFocusVisibleOutline(within(alert).getByRole("button", { name: "元に戻す" }));
      expectFocusVisibleOutline(within(alert).getByRole("button", { name: "閉じる" }));
    });

    it("成功通知の表示中に入力欄をクリックしても「元に戻す」が残る", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("スーパー北浜", "2000");
      await flushSingleExpenseEntrySave();
      expect(screen.getByText("スーパー北浜 2,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      fireEvent.click(screen.getByLabelText("合計金額"));
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.getByText("スーパー北浜 2,000円を保存しました")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "元に戻す" })).toBeEnabled();
    });

    it("成功通知は閉じるボタンで閉じる", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("スーパー北浜", "2000");
      await flushSingleExpenseEntrySave();
      const alert = screen.getByRole("alert");
      fireEvent.click(within(alert).getByRole("button", { name: "閉じる" }));
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.queryByText("スーパー北浜 2,000円を保存しました")).not.toBeInTheDocument();
    });

    it("成功通知はEscapeキーで閉じる", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("スーパー北浜", "2000");
      await flushSingleExpenseEntrySave();
      expect(screen.getByText("スーパー北浜 2,000円を保存しました")).toBeInTheDocument();

      fireEvent.keyDown(screen.getByLabelText("店舗名 / 支払先"), { key: "Escape" });
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.queryByText("スーパー北浜 2,000円を保存しました")).not.toBeInTheDocument();
    });

    it("取り消し失敗時の通知は閉じるボタンで閉じる", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      deleteExpenseEntryMock.mockRejectedValueOnce(new Error("delete failed"));
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("スーパー北浜", "2000");
      await flushSingleExpenseEntrySave();
      fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
      await flushSingleExpenseEntrySave();
      expect(
        screen.getByText("保存の取り消しに失敗しました。支出は残っています。"),
      ).toBeInTheDocument();

      const alert = screen.getByRole("alert");
      fireEvent.click(within(alert).getByRole("button", { name: "閉じる" }));
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(
        screen.queryByText("保存の取り消しに失敗しました。支出は残っています。"),
      ).not.toBeInTheDocument();
    });

    it("連続保存で2件目の通知は1件目の終了時刻を過ぎても「元に戻す」を押せる", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock
        .mockResolvedValueOnce(["entry-created-1"])
        .mockResolvedValueOnce(["entry-created-2"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("1件目の店", "1000");
      await flushSingleExpenseEntrySave();
      expect(screen.getByText("1件目の店 1,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      submitSingleExpenseEntry("2件目の店", "2000");
      await flushSingleExpenseEntrySave();
      expect(screen.getByText("2件目の店 2,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1_001);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByText("2件目の店 2,000円を保存しました")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
      await flushSingleExpenseEntrySave();

      expect(deleteExpenseEntryMock).toHaveBeenCalledWith({ expenseEntryId: "entry-created-2" });
    });

    it("連続保存で2件目の通知は2件目の保存から6秒で閉じる", async () => {
      vi.useFakeTimers();
      stubReducedMotion();
      createExpenseEntriesMock
        .mockResolvedValueOnce(["entry-created-1"])
        .mockResolvedValueOnce(["entry-created-2"]);
      renderSingleExpenseEntryForm();

      submitSingleExpenseEntry("1件目の店", "1000");
      await flushSingleExpenseEntrySave();
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      submitSingleExpenseEntry("2件目の店", "2000");
      await flushSingleExpenseEntrySave();
      expect(screen.getByText("2件目の店 2,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1_001);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByText("2件目の店 2,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(4_498);
      });
      expect(screen.getByText("2件目の店 2,000円を保存しました")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.queryByText("2件目の店 2,000円を保存しました")).not.toBeInTheDocument();
    });

    it("「元に戻す」を押すと保存した支出1件だけを削除する", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));
      await user.click(await screen.findByRole("button", { name: "元に戻す" }));

      await waitFor(() => {
        expect(deleteExpenseEntryMock).toHaveBeenCalledWith({
          expenseEntryId: "entry-created-1",
        });
      });
      expect(deleteExpenseEntryMock).toHaveBeenCalledTimes(1);
    });

    it("「元に戻す」の削除に失敗したときは失敗を表示する", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
      deleteExpenseEntryMock.mockRejectedValueOnce(new Error("delete failed"));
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));
      await user.click(await screen.findByRole("button", { name: "元に戻す" }));

      expect(
        await screen.findByText("保存の取り消しに失敗しました。支出は残っています。"),
      ).toBeInTheDocument();
      expect(deleteExpenseEntryMock).toHaveBeenCalledTimes(1);
    });

    it("「元に戻す」を二重に押しても削除は1回だけ実行する", async () => {
      createExpenseEntriesMock.mockResolvedValueOnce(["entry-created-1"]);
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));
      const undoButton = await screen.findByRole("button", { name: "元に戻す" });
      fireEvent.click(undoButton);
      fireEvent.click(undoButton);

      await waitFor(() => {
        expect(deleteExpenseEntryMock).toHaveBeenCalledTimes(1);
      });
      expect(deleteExpenseEntryMock).toHaveBeenCalledWith({
        expenseEntryId: "entry-created-1",
      });
    });

    it("取り消し処理中は保存ボタンを押しても次の支出を保存しない", async () => {
      mockPendingDelete();
      const user = userEvent.setup();
      renderSingleExpenseEntryForm();
      await saveAndStartPendingUndo();

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "次の店");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      const saveButton = screen.getByRole("button", { name: "保存する" });
      expect(saveButton).toBeDisabled();
      expect(screen.getByText("取り消し処理が完了するまで保存できません")).toBeInTheDocument();

      fireEvent.click(saveButton);

      expect(createExpenseEntriesMock).toHaveBeenCalledTimes(1);
    });

    it("取り消し処理中はEnterで送信しても次の支出を保存しない", async () => {
      mockPendingDelete();
      const user = userEvent.setup();
      renderSingleExpenseEntryForm();
      await saveAndStartPendingUndo();

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "次の店");
      await user.type(screen.getByLabelText("合計金額"), "2000{Enter}");
      await flushSingleExpenseEntrySave();

      expect(createExpenseEntriesMock).toHaveBeenCalledTimes(1);
    });

    it("取り消しに失敗したときは失敗を表示し、その後は保存できる", async () => {
      createExpenseEntriesMock
        .mockResolvedValueOnce(["entry-created-1"])
        .mockResolvedValueOnce(["entry-created-2"]);
      const deleteDeferred = mockPendingDelete();
      const user = userEvent.setup();
      renderSingleExpenseEntryForm();
      await saveAndStartPendingUndo();

      submitSingleExpenseEntry("次の店", "2000");
      await flushSingleExpenseEntrySave();
      deleteDeferred.reject(new Error("delete failed"));

      expect(
        await screen.findByText("保存の取り消しに失敗しました。支出は残っています。"),
      ).toBeInTheDocument();
      const saveButton = screen.getByRole("button", { name: "保存する" });
      expect(saveButton).toBeEnabled();

      await user.click(saveButton);

      await waitFor(() => {
        expect(createExpenseEntriesMock).toHaveBeenCalledTimes(2);
      });
    });

    it("取り消しが成功した後は保存できる", async () => {
      const deleteDeferred = mockPendingDelete();
      const user = userEvent.setup();
      renderSingleExpenseEntryForm();
      await saveAndStartPendingUndo();

      deleteDeferred.resolve(null);
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "保存する" })).toBeEnabled();
      });

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "次の店");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() => {
        expect(createExpenseEntriesMock).toHaveBeenCalledTimes(2);
      });
    });

    it("500文字を超えるメモは保存せずエラーを表示する", async () => {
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
      await user.type(screen.getByLabelText("合計金額"), "2000");
      fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "あ".repeat(501) } });
      await user.click(screen.getByRole("button", { name: "保存する" }));

      expect(await screen.findByText("メモは 500 文字まで入れられます")).toBeInTheDocument();
      expect(createExpenseEntriesMock).not.toHaveBeenCalled();
      expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スーパー北浜");
    });

    it("初期表示では「店舗名 / 支払先」に自動フォーカスしない", () => {
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      expect(screen.getByLabelText("店舗名 / 支払先")).not.toHaveFocus();
    });

    it("合計金額でEnterを押して保存に成功しても、「店舗名 / 支払先」へフォーカスを移さない", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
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
        expect(shopNameInput).not.toHaveFocus();
      });
    });

    it("「保存する」をクリックして保存に成功しても、「店舗名 / 支払先」へフォーカスを移さない", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      const shopNameInput = screen.getByLabelText("店舗名 / 支払先");
      await user.type(shopNameInput, "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() => {
        expect(shopNameInput).toHaveValue("");
        expect(shopNameInput).not.toHaveFocus();
      });
    });

    it("保存失敗時は「店舗名 / 支払先」へフォーカスを移さない", async () => {
      createExpenseEntriesMock.mockRejectedValueOnce(new Error("保存に失敗しました"));
      const user = userEvent.setup();
      renderWithProviders(
        <ExpenseEntryForm
          todayDate="2026-06-02"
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
          todayDate="2026-06-02"
          weekStartDate="2026-06-02"
          weekEndDate="2026-06-08"
          categories={categories}
        />,
      );

      await user.type(screen.getByLabelText("店舗名 / 支払先"), "スーパー北浜");
      await user.type(screen.getByLabelText("合計金額"), "2000");
      await user.click(screen.getByRole("button", { name: "保存する" }));

      await waitFor(() => {
        expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("");
      });

      await user.click(screen.getByRole("tab", { name: "収入" }));
      await user.click(screen.getByRole("tab", { name: "支出" }));

      expect(screen.getByLabelText("店舗名 / 支払先")).not.toHaveFocus();
    });
  });
});
