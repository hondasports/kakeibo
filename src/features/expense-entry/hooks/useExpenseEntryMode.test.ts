import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { resolveEntryDefaultDate, useExpenseEntryMode } from "./useExpenseEntryMode";

const categories = [
  { _id: "cat-food" as Id<"categories">, name: "食費", color: "#AAB7C4" },
  { _id: "cat-daily" as Id<"categories">, name: "日用品", color: "#A6B28B" },
];

function renderMode(weekStartDate: string, todayDate = "2026-11-18") {
  return renderHook(
    ({ weekStartDate: ws, todayDate: today }) =>
      useExpenseEntryMode({ weekStartDate: ws, todayDate: today, categories }),
    { initialProps: { weekStartDate, todayDate } },
  );
}

function renderModeWithInitialEntryDate(
  initialEntryDate: string,
  weekStartDate = "2026-11-16",
  todayDate = "2026-11-18",
) {
  return renderHook(
    ({ weekStartDate: ws, todayDate: today }) =>
      useExpenseEntryMode({
        weekStartDate: ws,
        todayDate: today,
        categories,
        initialEntryDate,
      }),
    { initialProps: { weekStartDate, todayDate } },
  );
}

describe("resolveEntryDefaultDate", () => {
  it("表示週に今日が含まれれば今日を返す", () => {
    expect(resolveEntryDefaultDate("2026-11-16", "2026-11-18")).toBe("2026-11-18");
  });

  it("週の初日・末日が今日でも今日を返す", () => {
    expect(resolveEntryDefaultDate("2026-11-16", "2026-11-16")).toBe("2026-11-16");
    expect(resolveEntryDefaultDate("2026-11-16", "2026-11-22")).toBe("2026-11-22");
  });

  it("今日が週より前・後なら週初日を返す", () => {
    expect(resolveEntryDefaultDate("2026-11-16", "2026-11-15")).toBe("2026-11-16");
    expect(resolveEntryDefaultDate("2026-11-16", "2026-11-23")).toBe("2026-11-16");
  });
});

describe("useExpenseEntryMode 日付の初期値", () => {
  it("表示週に今日が含まれるとき、日付の初期値は今日になる", () => {
    const { result } = renderMode("2026-11-16");

    expect(result.current.date).toBe("2026-11-18");
  });

  it("表示週に今日が含まれないとき、日付の初期値は週初日になる", () => {
    const { result } = renderMode("2026-11-09");

    expect(result.current.date).toBe("2026-11-09");
  });

  it("今日が表示週の翌日なら、日付の初期値は週初日になる", () => {
    const { result } = renderMode("2026-11-16", "2026-11-23");

    expect(result.current.date).toBe("2026-11-16");
  });

  it("週内の初期日付を今日より優先し、ほかの入力欄は空のままにする", () => {
    const { result } = renderModeWithInitialEntryDate("2026-11-17");

    expect(result.current.date).toBe("2026-11-17");
    expect(result.current.shopName).toBe("");
    expect(result.current.sourceAmount).toBe("");
  });

  it("初期日付は手動選択と同じく今日の更新に追従しない", () => {
    const { result, rerender } = renderModeWithInitialEntryDate("2026-11-17");

    rerender({ weekStartDate: "2026-11-16", todayDate: "2026-11-19" });

    expect(result.current.date).toBe("2026-11-17");
  });

  it("週外・不正な初期日付は無視して通常の初期日付にする", () => {
    const beforeWeek = renderModeWithInitialEntryDate("2026-11-15");
    expect(beforeWeek.result.current.date).toBe("2026-11-18");
    beforeWeek.unmount();

    const afterWeek = renderModeWithInitialEntryDate("2026-11-23");
    expect(afterWeek.result.current.date).toBe("2026-11-18");
    afterWeek.unmount();

    const malformed = renderModeWithInitialEntryDate("2026-11-1");
    expect(malformed.result.current.date).toBe("2026-11-18");
    malformed.unmount();
  });

  it("週移動で通常規則へリセットし、戻っても初期日付を再適用しない", () => {
    const { result, rerender } = renderModeWithInitialEntryDate("2026-11-17");

    rerender({ weekStartDate: "2026-11-23", todayDate: "2026-11-18" });
    expect(result.current.date).toBe("2026-11-23");

    rerender({ weekStartDate: "2026-11-16", todayDate: "2026-11-18" });
    expect(result.current.date).toBe("2026-11-18");
  });

  it("週を移動すると日付が同じ規則でリセットされ、戻ると今日基準に戻る", () => {
    const { result, rerender } = renderMode("2026-11-16");
    expect(result.current.date).toBe("2026-11-18");

    act(() => result.current.setDate("2026-11-20"));
    expect(result.current.date).toBe("2026-11-20");

    // 前の週へ移動: 今日を含まないので週初日にリセット
    rerender({ weekStartDate: "2026-11-09", todayDate: "2026-11-18" });
    expect(result.current.date).toBe("2026-11-09");

    // 今週へ戻る: 今日が含まれるので今日にリセット
    rerender({ weekStartDate: "2026-11-16", todayDate: "2026-11-18" });
    expect(result.current.date).toBe("2026-11-18");
  });

  it("週移動で手動選択が解除され、その後は再び今日に追従する", () => {
    const { result, rerender } = renderMode("2026-11-16", "2026-11-18");

    act(() => result.current.setDate("2026-11-20"));
    rerender({ weekStartDate: "2026-11-23", todayDate: "2026-11-18" });
    expect(result.current.date).toBe("2026-11-23");

    rerender({ weekStartDate: "2026-11-23", todayDate: "2026-11-24" });
    expect(result.current.date).toBe("2026-11-24");
  });

  it("保存後のリセットで日付は引き継がれる", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.setDate("2026-11-20"));
    act(() => result.current.resetAfterSave());

    expect(result.current.date).toBe("2026-11-20");
  });

  it("保存後も日付を自分で選んでいなければ今日に追従する", () => {
    const { result, rerender } = renderMode("2026-11-16", "2026-11-18");

    act(() => result.current.resetAfterSave());
    rerender({ weekStartDate: "2026-11-16", todayDate: "2026-11-19" });

    expect(result.current.date).toBe("2026-11-19");
  });
});

describe("useExpenseEntryMode カテゴリの引き継ぎ", () => {
  it("初期値はカテゴリ一覧の先頭になる", () => {
    const { result } = renderMode("2026-11-16");
    expect(result.current.items[0]?.categoryId).toBe("cat-food");
  });

  it("保存後のリセットで前回選択したカテゴリを引き継ぐ", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.handleItemChange(0, "categoryId", "cat-daily"));
    act(() => result.current.resetAfterSave());

    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
  });

  it("引き継ぐカテゴリが一覧に無いときは先頭カテゴリへフォールバックする", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.handleItemChange(0, "categoryId", "cat-deleted"));
    act(() => result.current.resetAfterSave());

    expect(result.current.items[0]?.categoryId).toBe("cat-food");
  });

  it("複数項目モードで保存したあとのリセットでも先頭項目のカテゴリを引き継ぐ", () => {
    const { result } = renderMode("2026-11-16");
    act(() => {
      result.current.setShopName("スーパー北浜");
      result.current.setSourceAmount("5000");
    });
    act(() => result.current.handleEnterMultiMode());
    expect(result.current.isMultiMode).toBe(true);

    act(() => result.current.handleItemChange(0, "categoryId", "cat-daily"));
    act(() => result.current.resetAfterSave());

    expect(result.current.isMultiMode).toBe(false);
    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
  });

  it("カテゴリが後からロードされたとき、未選択の先頭項目には先頭カテゴリが入る", () => {
    const { result, rerender } = renderHook(
      ({ cats }) =>
        useExpenseEntryMode({
          weekStartDate: "2026-11-16",
          todayDate: "2026-11-18",
          categories: cats,
        }),
      { initialProps: { cats: [] as typeof categories } },
    );
    expect(result.current.items[0]?.categoryId).toBe("");

    rerender({ cats: categories });
    expect(result.current.items[0]?.categoryId).toBe("cat-food");
  });
});

describe("useExpenseEntryMode 複数項目モードとの行き来", () => {
  function enterMultiMode(result: ReturnType<typeof renderMode>["result"]) {
    act(() => {
      result.current.setShopName("スーパー北浜");
      result.current.setSourceAmount("5000");
    });
    act(() => result.current.handleEnterMultiMode());
  }

  it("単一→複数モード移行時にメモとカテゴリを引き継ぐ", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.handleItemChange(0, "categoryId", "cat-daily"));
    act(() => result.current.setMemo("定期購入"));
    enterMultiMode(result);

    expect(result.current.isMultiMode).toBe(true);
    expect(result.current.memo).toBe("定期購入");
    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
    expect(result.current.items[0]?.title).toBe("スーパー北浜");
  });

  it("入力済みの明細が2件未満なら確認なしで単一モードへ戻り、合計を金額に入れる", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.setMemo("定期購入"));
    enterMultiMode(result);
    act(() => result.current.handleItemChange(0, "amountYen", "3000"));

    act(() => result.current.handleExitMultiMode());

    expect(result.current.showExitMultiConfirm).toBe(false);
    expect(result.current.isMultiMode).toBe(false);
    expect(result.current.sourceAmount).toBe("3000");
    expect(result.current.memo).toBe("定期購入");
    expect(result.current.items[0]?.categoryId).toBe("cat-food");
    expect(result.current.shopName).toBe("スーパー北浜");
  });

  it("明細が未入力なら既存の合計金額を保持したまま単一モードへ戻る", () => {
    const { result } = renderMode("2026-11-16");
    enterMultiMode(result);

    act(() => result.current.handleExitMultiMode());

    expect(result.current.isMultiMode).toBe(false);
    expect(result.current.sourceAmount).toBe("5000");
  });

  it("入力済みの明細が2件以上あるときは確認を出し、確認で単一モードへ戻る", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.handleItemChange(0, "categoryId", "cat-daily"));
    act(() => result.current.setMemo("定期購入"));
    enterMultiMode(result);
    act(() => result.current.handleItemChange(0, "amountYen", "3000"));
    act(() => result.current.handleAddItem());
    act(() => result.current.handleItemChange(1, "title", "日用品"));
    act(() => result.current.handleItemChange(1, "amountYen", "2000"));

    act(() => result.current.handleExitMultiMode());

    expect(result.current.showExitMultiConfirm).toBe(true);
    expect(result.current.isMultiMode).toBe(true);

    act(() => result.current.handleConfirmExitMultiMode());

    expect(result.current.showExitMultiConfirm).toBe(false);
    expect(result.current.isMultiMode).toBe(false);
    // 金額は明細合計、カテゴリは先頭項目のもの、メモは引き継ぐ
    expect(result.current.sourceAmount).toBe("5000");
    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
    expect(result.current.memo).toBe("定期購入");
    expect(result.current.shopName).toBe("スーパー北浜");
  });

  it("確認をキャンセルすると複数項目モードと入力内容が保持される", () => {
    const { result } = renderMode("2026-11-16");
    enterMultiMode(result);
    act(() => result.current.handleItemChange(0, "amountYen", "3000"));
    act(() => result.current.handleAddItem());
    act(() => result.current.handleItemChange(1, "amountYen", "2000"));

    act(() => result.current.handleExitMultiMode());
    act(() => result.current.handleCancelExitMultiMode());

    expect(result.current.showExitMultiConfirm).toBe(false);
    expect(result.current.isMultiMode).toBe(true);
    expect(result.current.items).toHaveLength(2);
    expect(result.current.items[0]?.amountYen).toBe("3000");
    expect(result.current.items[1]?.amountYen).toBe("2000");
  });

  it("先頭の明細を削除しても支出全体のメモは保持される", () => {
    const { result } = renderMode("2026-11-16");
    act(() => result.current.setMemo("立替分"));
    enterMultiMode(result);
    act(() => result.current.handleAddItem());
    act(() => result.current.handleRemoveItem(0));

    expect(result.current.memo).toBe("立替分");

    act(() => result.current.handleExitMultiMode());

    expect(result.current.isMultiMode).toBe(false);
    expect(result.current.memo).toBe("立替分");
  });
});

describe("initialPrefill / applyEntryPrefill", () => {
  const prefill = {
    title: "スーパー",
    amountYen: 3000,
    categoryId: "cat-daily" as Id<"categories">,
    memo: "週末まとめ買い",
  };

  it("initialPrefill で店名・金額・カテゴリ・メモが初期化される", () => {
    const { result } = renderHook(() =>
      useExpenseEntryMode({
        weekStartDate: "2026-11-16",
        todayDate: "2026-11-18",
        categories,
        initialPrefill: prefill,
      }),
    );
    expect(result.current.shopName).toBe("スーパー");
    expect(result.current.sourceAmount).toBe("3000");
    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
    expect(result.current.memo).toBe("週末まとめ買い");
  });

  it("applyEntryPrefill で入力済みフォームを上書きし単一モードに戻す", () => {
    const { result } = renderHook(() =>
      useExpenseEntryMode({ weekStartDate: "2026-11-16", todayDate: "2026-11-18", categories }),
    );
    act(() => {
      result.current.setShopName("別の店");
      result.current.setSourceAmount("999");
    });
    act(() => {
      result.current.applyEntryPrefill(prefill);
    });
    expect(result.current.shopName).toBe("スーパー");
    expect(result.current.sourceAmount).toBe("3000");
    expect(result.current.items[0]?.categoryId).toBe("cat-daily");
    expect(result.current.isMultiMode).toBe(false);
  });

  it("prefill のカテゴリが一覧に無ければ先頭カテゴリにフォールバックする", () => {
    const { result } = renderHook(() =>
      useExpenseEntryMode({
        weekStartDate: "2026-11-16",
        todayDate: "2026-11-18",
        categories,
        initialPrefill: { ...prefill, categoryId: "cat-unknown" as Id<"categories"> },
      }),
    );
    expect(result.current.items[0]?.categoryId).toBe("cat-food");
  });
});
