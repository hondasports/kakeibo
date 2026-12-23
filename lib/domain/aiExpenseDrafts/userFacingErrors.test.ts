import { RECEIPT_ANALYSIS_DAILY_LIMIT_ERROR } from "../receiptAnalysisJobs/dailyUsage";
import { getReviewItemReplaceErrorMessage } from "./reviewItemReplace";
import { describe, expect, it } from "vitest";
import {
  getAiExpenseQueueDeleteErrorMessage,
  getAiExpenseQueueRegistrationErrorMessage,
  getAiExpenseQueueReviewErrorMessage,
  getDraftItemWindowErrorMessage,
} from "./userFacingErrors";

describe("AI 下書きキューのユーザー向けエラーメッセージ", () => {
  it("操作ごとに区別できる固定文言を返す", () => {
    expect(getAiExpenseQueueRegistrationErrorMessage()).toBe(
      "登録に失敗しました。時間をおいて再度お試しください。",
    );
    expect(getAiExpenseQueueDeleteErrorMessage()).toBe(
      "削除に失敗しました。時間をおいて再度お試しください。",
    );
    expect(getAiExpenseQueueReviewErrorMessage()).toBe(
      "保存に失敗しました。入力内容を確認して再度お試しください。",
    );
  });
});

it("判定窓超過のエラー内容だけ理由を表示する", () => {
  expect(
    getDraftItemWindowErrorMessage(
      getReviewItemReplaceErrorMessage("existing_items_exceed_window"),
    ),
  ).toContain("100件を超える");
  expect(getDraftItemWindowErrorMessage(new Error("unexpected"))).toBeUndefined();
});

it("日次上限の構造化エラーは翌日の案内を表示し、未知の内容は表示しない", () => {
  expect(getDraftItemWindowErrorMessage(RECEIPT_ANALYSIS_DAILY_LIMIT_ERROR)).toBe(
    RECEIPT_ANALYSIS_DAILY_LIMIT_ERROR,
  );
  expect(getDraftItemWindowErrorMessage("[receipt_analysis:daily_limit]")).toBeUndefined();
  expect(getDraftItemWindowErrorMessage("internal database error")).toBeUndefined();
});
