import { describe, expect, it } from "vitest";
import { buildDashboardWeekOverview } from "./weekOverview";

const FORBIDDEN_PATTERN = /[+\-−¥%]/;
const BLAMING_WORDS = ["使いすぎ", "注意"];
const TODAY = "2026-06-17";
const EMPTY_WEEK_COPY = "今週はまだ記録がありません。1件から書けます";
const BATCH_RECEIPT_COPY = `${EMPTY_WEEK_COPY}。溜まったレシートはまとめて読み取れます`;

const withRecord = {
  hasAnyRecord: true,
  isCurrentWeek: true,
  latestRecordDate: "2026-06-10",
  today: TODAY,
};
const withoutRecord = {
  hasAnyRecord: false,
  isCurrentWeek: true,
  latestRecordDate: null,
  today: TODAY,
};

describe("buildDashboardWeekOverview", () => {
  it.each([
    {
      name: "前週データなし・今週0件",
      input: { count: 0, currentTotalAmountYen: 0, prevWeekTotalAmountYen: null, ...withoutRecord },
      expected: EMPTY_WEEK_COPY,
    },
    {
      name: "前週データなし・今週1件",
      input: { count: 1, currentTotalAmountYen: 1200, prevWeekTotalAmountYen: null, ...withRecord },
      expected: "先週の記録がないため、比較データはまだありません",
    },
    {
      name: "前週0円・今週0件かつ0円",
      input: { count: 0, currentTotalAmountYen: 0, prevWeekTotalAmountYen: 0, ...withoutRecord },
      expected: EMPTY_WEEK_COPY,
    },
    {
      name: "前週0円・今週500円（差500円以内）",
      input: { count: 1, currentTotalAmountYen: 500, prevWeekTotalAmountYen: 0, ...withRecord },
      expected: "先週と同じくらい",
    },
    {
      name: "前週0円・今週501円（差500円超）",
      input: { count: 1, currentTotalAmountYen: 501, prevWeekTotalAmountYen: 0, ...withRecord },
      expected: "先週より 501円 多め",
    },
    {
      name: "前週0円・今週3,200円",
      input: { count: 2, currentTotalAmountYen: 3200, prevWeekTotalAmountYen: 0, ...withRecord },
      expected: "先週より 3,200円 多め",
    },
    {
      name: "前週10,000円・今週11,000円（ちょうど+10%）",
      input: {
        count: 3,
        currentTotalAmountYen: 11000,
        prevWeekTotalAmountYen: 10000,
        ...withRecord,
      },
      expected: "先週と同じくらい",
    },
    {
      name: "前週10,000円・今週9,000円（ちょうど-10%）",
      input: {
        count: 3,
        currentTotalAmountYen: 9000,
        prevWeekTotalAmountYen: 10000,
        ...withRecord,
      },
      expected: "先週と同じくらい",
    },
    {
      name: "前週10,000円・今週11,001円（10%超かつ500円超）",
      input: {
        count: 3,
        currentTotalAmountYen: 11001,
        prevWeekTotalAmountYen: 10000,
        ...withRecord,
      },
      expected: "先週より 1,001円 多め",
    },
    {
      name: "前週10,000円・今週8,999円（10%超かつ500円超）",
      input: {
        count: 3,
        currentTotalAmountYen: 8999,
        prevWeekTotalAmountYen: 10000,
        ...withRecord,
      },
      expected: "先週より 1,001円 少なめ",
    },
    {
      name: "前週1,000円・今週1,500円（50%増だが差500円）",
      input: { count: 2, currentTotalAmountYen: 1500, prevWeekTotalAmountYen: 1000, ...withRecord },
      expected: "先週と同じくらい",
    },
    {
      name: "前週1,000円・今週1,501円（10%超かつ501円）",
      input: { count: 2, currentTotalAmountYen: 1501, prevWeekTotalAmountYen: 1000, ...withRecord },
      expected: "先週より 501円 多め",
    },
    {
      name: "前週10,000円・今週6,800円",
      input: {
        count: 2,
        currentTotalAmountYen: 6800,
        prevWeekTotalAmountYen: 10000,
        ...withRecord,
      },
      expected: "先週より 3,200円 少なめ",
    },
    {
      name: "収入だけがある週は支出0件でも従来の比較文を使う",
      input: { count: 0, currentTotalAmountYen: 0, prevWeekTotalAmountYen: 7000, ...withRecord },
      expected: "先週より 7,000円 少なめ",
    },
    {
      name: "最後の記録から13日の0件週",
      input: {
        count: 0,
        currentTotalAmountYen: 0,
        prevWeekTotalAmountYen: null,
        hasAnyRecord: false,
        isCurrentWeek: true,
        latestRecordDate: "2026-06-04",
        today: TODAY,
      },
      expected: EMPTY_WEEK_COPY,
    },
    {
      name: "最後の記録から14日の0件週",
      input: {
        count: 0,
        currentTotalAmountYen: 0,
        prevWeekTotalAmountYen: null,
        hasAnyRecord: false,
        isCurrentWeek: true,
        latestRecordDate: "2026-06-03",
        today: TODAY,
      },
      expected: BATCH_RECEIPT_COPY,
    },
    {
      name: "過去週0件はまとめ読み取りを案内せず中性の一文にする",
      input: {
        count: 0,
        currentTotalAmountYen: 0,
        prevWeekTotalAmountYen: null,
        hasAnyRecord: false,
        isCurrentWeek: false,
        latestRecordDate: "2026-06-03",
        today: TODAY,
      },
      expected: "この週は記録がありません",
    },
    {
      name: "過去週で収入だけあるときは支出なしを現在週と区別して言う",
      input: {
        count: 0,
        currentTotalAmountYen: 0,
        prevWeekTotalAmountYen: null,
        hasAnyRecord: true,
        isCurrentWeek: false,
        latestRecordDate: "2026-06-10",
        today: TODAY,
      },
      expected: "この週は支出の記録がありません",
    },
  ])("$name は期待する文言を返し、記号や責める語調を含まない", ({ input, expected }) => {
    const result = buildDashboardWeekOverview(input);

    expect(result).toBe(expected);
    expect(result).not.toMatch(FORBIDDEN_PATTERN);
    for (const word of BLAMING_WORDS) {
      expect(result).not.toContain(word);
    }
  });
});
