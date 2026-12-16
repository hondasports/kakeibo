import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReviewStatusBanner } from "./ReviewStatusBanner";
import type { ReviewChecks } from "../../../../lib/domain/aiExpenseDrafts/reviewChecks";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";

const matchedChecks: ReviewChecks = {
  amount: { status: "matched", variant: "direct" },
  taxRate: { status: "matched", rows: [] },
};

/**
 * 金額がまだ確定していない（amountConfirmed=false）ときの表示を、本番の ReviewDialog.tsx と
 * 同じ props で描画する。amountTaxResolved は金額・税の判定が未解決でないこと、
 * receiptIssues はレシート全体の読み取り確認（ここでは無し）。
 */
function renderBanner(
  checks: ReviewChecks,
  issues: ReviewGuidanceItem[] = [],
  unresolvedTaxItemCount = 0,
  onJump = vi.fn(),
) {
  render(
    <ReviewStatusBanner
      checks={checks}
      amountTaxResolved
      amountConfirmed={false}
      itemCount={3}
      issues={issues}
      unresolvedTaxItemCount={unresolvedTaxItemCount}
      taxModelActive
      receiptIssues={[]}
      busy={false}
      onJump={onJump}
    />,
  );
  return { banner: screen.getByRole("region", { name: "全体の確認状態" }), onJump };
}

describe("ReviewStatusBanner", () => {
  // 本番では、金額・税率が一致していても必須の確認が商品の行にだけ残ると amountConfirmed=false になり、
  // 全体の欄には一致だけを伝える（商品の行の確認は各行に出る）。
  it("すべて一致し全体への確認項目が無ければ成功メッセージを表示する", () => {
    const { banner } = renderBanner(matchedChecks);
    expect(within(banner).getByText("金額は一致しています。")).toBeInTheDocument();
  });

  it("金額不一致は差額と確認ボタンを表示する", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const { banner } = renderBanner(
      {
        amount: {
          status: "mismatch",
          variant: "external",
          mismatchStep: "itemsVsSubtotal",
          itemsPrintedTotalYen: 4292,
          printedSubtotalYen: 4300,
          differenceYen: -8,
          focusTarget: "items",
        },
        taxRate: matchedChecks.taxRate,
      },
      [],
      0,
      onJump,
    );
    expect(within(banner).getByText("印字額と明細の金額が一致していません")).toBeInTheDocument();
    expect(
      within(banner).getByText(
        "商品の合計とレシートの小計が8円合いません。商品の税込／税抜・税率を確認してください。",
      ),
    ).toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "金額を確認する" }));
    expect(onJump).toHaveBeenCalledWith("items");
  });

  it.each([
    [
      "itemsVsPaid",
      "商品の合計と支払額が62円合いません。商品の税込／税抜・税率を確認してください。",
    ],
    [
      "subtotalTaxVsPaid",
      "レシートの小計と税額の合計と支払額が62円合いません。商品の税込／税抜・税率を確認してください。",
    ],
  ] as const)("%s の不一致は比較対象と差額を表示する", (mismatchStep, message) => {
    const { banner } = renderBanner({
      amount: { status: "mismatch", variant: "direct", mismatchStep, differenceYen: -62 },
      taxRate: matchedChecks.taxRate,
    });
    expect(within(banner).getByText(message)).toBeInTheDocument();
  });

  it("差額が不明な不一致は商品一覧への確認案内を表示する", () => {
    const { banner } = renderBanner({
      amount: { status: "mismatch", variant: "direct" },
      taxRate: matchedChecks.taxRate,
    });
    expect(
      within(banner).getByText("商品一覧の金額確認と、商品の税込／税抜・税率を確認してください。"),
    ).toBeInTheDocument();
  });

  it("税率設定の不一致は修正対象だけを案内する", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const { banner } = renderBanner(
      {
        amount: matchedChecks.amount,
        taxRate: {
          status: "mismatch",
          rows: [
            {
              taxRatePercent: 8,
              printedYen: 2912,
              currentYen: 0,
              status: "mismatch",
              differenceYen: -2912,
            },
          ],
          focusTarget: "items",
        },
      },
      [],
      0,
      onJump,
    );
    expect(within(banner).getByText("商品の税率を確認してください")).toBeInTheDocument();
    expect(
      within(banner).getByText(/レシートの税内訳と、商品の税率設定が一致/),
    ).toBeInTheDocument();
    expect(within(banner).queryByText(/税率別の明細合計/)).not.toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "税率を確認する" }));
    expect(onJump).toHaveBeenCalledWith("items");
  });

  it("比較不能は警告表示し、理由と確認ボタンを出す", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const { banner } = renderBanner(
      {
        amount: matchedChecks.amount,
        taxRate: {
          status: "uncomparable",
          rows: [],
          reason: "割引対象の商品が未確定のため、税率別に集計できません",
          focusTarget: "discount-1",
        },
      },
      [],
      0,
      onJump,
    );
    expect(within(banner).getByText("商品の税率を確認してください")).toBeInTheDocument();
    expect(
      within(banner).getByText("割引対象の商品が未確定のため、税率別に集計できません"),
    ).toBeInTheDocument();
    expect(within(banner).queryByText(/税率別の明細合計/)).not.toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "税率を確認する" }));
    expect(onJump).toHaveBeenCalledWith("discount-1");
  });

  it("個別の修正・確認項目はリンク付きリストで表示する", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const { banner } = renderBanner(
      matchedChecks,
      [
        {
          id: "discount-1",
          message: "「値引」：割引対象の商品を選択してください。",
          target: "discount-1",
          required: true,
        },
      ],
      0,
      onJump,
    );
    expect(within(banner).getByText(/割引対象の商品を選択/)).toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "修正箇所へ" }));
    expect(onJump).toHaveBeenCalledWith("discount-1");
  });

  it("金額と税率別集計が一致し全体への確認項目が無ければ成功メッセージだけを表示する", () => {
    const { banner } = renderBanner(matchedChecks);
    expect(within(banner).queryByText("レシート全体の確認")).not.toBeInTheDocument();
    expect(within(banner).getByText("金額は一致しています。")).toBeInTheDocument();
  });

  it("税率未確定による比較不能は1つの案内にまとめる", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const { banner } = renderBanner(
      {
        amount: {
          status: "uncomparable",
          variant: "direct",
          reason: "税率が未確定です",
          blockerCode: "unresolved-tax",
          affectedItemIds: ["item-1", "item-2", "item-3"],
          focusTarget: "item-1",
        },
        taxRate: {
          status: "uncomparable",
          rows: [],
          reason: "税率が未確定です",
          blockerCode: "unresolved-tax",
          affectedItemIds: ["item-1", "item-2", "item-3"],
          focusTarget: "item-1",
        },
      },
      [],
      3,
      onJump,
    );
    expect(within(banner).getByText("税設定の確認が必要な商品があります")).toBeInTheDocument();
    expect(within(banner).getByText(/確認が必要な商品が3件/)).toBeInTheDocument();
    expect(within(banner).queryByText("レシート全体の確認")).not.toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "税設定を確認する" }));
    expect(onJump).toHaveBeenCalledWith("item-1");
  });

  it("税内訳の保留を商品の税設定未確定と表示しない", () => {
    const blocker = {
      status: "uncomparable" as const,
      blockerCode: "unverified-tax-summary" as const,
      reason: "税内訳を確認してください",
      affectedItemIds: ["item-1"],
    };
    const { banner } = renderBanner({
      amount: { ...blocker, variant: "external" },
      taxRate: { ...blocker, rows: [] },
    });
    expect(within(banner).getByText("商品の金額を確認してください")).toBeInTheDocument();
    expect(
      within(banner).queryByText("税設定の確認が必要な商品があります"),
    ).not.toBeInTheDocument();
  });

  it("税込／税抜の矛盾による比較不能は1つの案内にまとめる", async () => {
    const user = userEvent.setup();
    const onJump = vi.fn();
    const conflict = {
      status: "uncomparable" as const,
      reason: "商品の税込／税抜設定が、レシートの税内訳と一致していません",
      blockerCode: "basis-conflict" as const,
      affectedItemIds: ["item-1", "item-2"],
      focusTarget: "item-1",
    };
    const { banner } = renderBanner(
      {
        amount: { ...conflict, variant: "direct" },
        taxRate: { ...conflict, rows: [] },
      },
      [],
      0,
      onJump,
    );
    expect(
      within(banner).getByText("商品の税込／税抜設定が、レシートの税内訳と一致していません"),
    ).toBeInTheDocument();
    expect(within(banner).getByText(/一致していない商品が2件/)).toBeInTheDocument();
    expect(within(banner).queryByText("金額を比較できません")).not.toBeInTheDocument();
    expect(within(banner).queryByText("税率別の明細合計を比較できません")).not.toBeInTheDocument();
    await user.click(within(banner).getByRole("button", { name: "該当商品を確認する" }));
    expect(onJump).toHaveBeenCalledWith("item-1");
  });

  // 本番の ReviewDialog は金額確定時に issues・receiptIssues を空で渡す。ここでは渡されても
  // 一致の表示だけになることを確かめるため、あえて確認項目を渡す。
  it("金額一致時は見出しと商品合計・支払額だけを出し、他の確認案内を出さない", () => {
    render(
      <ReviewStatusBanner
        checks={{
          amount: {
            status: "matched",
            variant: "direct",
            itemsComparableTotalYen: 560,
            paidTotalYen: 560,
          },
          taxRate: {
            status: "uncomparable",
            rows: [],
            reason: "税率別の対象額が読み取れていません",
          },
        }}
        amountTaxResolved
        amountConfirmed
        taxModelActive
        itemCount={3}
        issues={[{ id: "amount-x", message: "確認メッセージ", target: "items", required: false }]}
        receiptIssues={[
          {
            id: "reading",
            message: "読み取り確認",
            target: "items",
            required: false,
            scope: "receipt",
          },
        ]}
        unresolvedTaxItemCount={0}
        busy={false}
        onJump={vi.fn()}
      />,
    );
    const region = screen.getByRole("region", { name: "全体の確認状態" });
    expect(within(region).getByText("金額は一致しています")).toBeVisible();
    expect(within(region).getByText("商品の合計（3件）")).toBeVisible();
    expect(within(region).getByText("支払額")).toBeVisible();
    expect(within(region).getAllByText("560円")).toHaveLength(2);
    expect(within(region).queryByText("確認メッセージ")).not.toBeInTheDocument();
    expect(within(region).queryByText("レシート全体の確認")).not.toBeInTheDocument();
    expect(
      within(region).queryByText("税率別の対象額が読み取れていません"),
    ).not.toBeInTheDocument();
  });
  it("税込と税抜が混在しても、商品の合計は税込として示す（variant が external でなくても）", () => {
    render(
      <ReviewStatusBanner
        checks={{
          amount: {
            status: "matched",
            variant: "direct",
            itemsPrintedTotalYen: 208,
            itemsComparableTotalYen: 218,
            paidTotalYen: 218,
          },
          taxRate: matchedChecks.taxRate,
        }}
        amountTaxResolved
        amountConfirmed
        taxModelActive
        itemCount={2}
        issues={[]}
        unresolvedTaxItemCount={0}
        busy={false}
        onJump={vi.fn()}
      />,
    );
    expect(screen.getByText("商品の合計（税込・2件）")).toBeVisible();
    expect(screen.getAllByText("218円")).toHaveLength(2);
  });
  it("全商品が税込で表示金額の合計と税込合計が同じなら、税込とは付けない", () => {
    render(
      <ReviewStatusBanner
        checks={{
          amount: {
            status: "matched",
            variant: "direct",
            itemsPrintedTotalYen: 560,
            itemsComparableTotalYen: 560,
            paidTotalYen: 560,
          },
          taxRate: matchedChecks.taxRate,
        }}
        amountTaxResolved
        amountConfirmed
        taxModelActive
        itemCount={3}
        issues={[]}
        unresolvedTaxItemCount={0}
        busy={false}
        onJump={vi.fn()}
      />,
    );
    expect(screen.getByText("商品の合計（3件）")).toBeVisible();
    expect(screen.queryByText(/税込・/)).not.toBeInTheDocument();
  });
  it("税抜明細の金額一致時は商品の合計を税込として示す", () => {
    render(
      <ReviewStatusBanner
        checks={{
          amount: {
            status: "matched",
            variant: "external",
            itemsComparableTotalYen: 110,
            paidTotalYen: 110,
          },
          taxRate: matchedChecks.taxRate,
        }}
        amountTaxResolved
        amountConfirmed
        taxModelActive
        itemCount={1}
        issues={[]}
        unresolvedTaxItemCount={0}
        busy={false}
        onJump={vi.fn()}
      />,
    );
    expect(screen.getByText("商品の合計（税込・1件）")).toBeVisible();
  });
});
