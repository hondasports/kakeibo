import { Alert, Button } from "@mui/material";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import type { HistorySortOrder } from "../../../../lib/domain/expenseSearch/filter";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";

/** 10,000件制限時の説明文を並び順に合わせて返す。 */
function getTruncatedResultMessage(sortOrder: HistorySortOrder): string {
  if (sortOrder === "amountDesc") {
    return "件数が多いため、新しい10,000件の中での金額順です。集計も同じ範囲が対象です。期間を絞ると全件から並べます。";
  }
  if (sortOrder === "dateAsc") {
    return "件数が多いため、一覧は古い10,000件、集計は新しい10,000件が対象です。期間を絞ると全件から並べます。";
  }
  return "件数が多いため、一覧・集計とも新しい10,000件が対象です。期間やキーワードで絞り込んでください。";
}

type ExpenseSearchResultWarningsProps = {
  displayResult: ExpenseSearchResult;
  searchError: Error | null;
  isAdditionalSearchError: boolean;
  retrySearch: () => void;
  sortOrder: HistorySortOrder;
};

/** 取得失敗と集計範囲の注意だけを表示する。 */
export function ExpenseSearchResultWarnings({
  displayResult,
  searchError,
  isAdditionalSearchError,
  retrySearch,
  sortOrder,
}: ExpenseSearchResultWarningsProps) {
  return (
    <>
      {searchError !== null ? (
        <Alert
          action={
            <Button
              color="inherit"
              onClick={retrySearch}
              size="small"
              sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
            >
              {isAdditionalSearchError ? "もう一度読み込む" : "再試行"}
            </Button>
          }
          severity="error"
          variant="outlined"
        >
          {isAdditionalSearchError
            ? "追加の履歴を読み込めませんでした。表示済みの履歴はそのまま残しています。"
            : "履歴検索に失敗しました。時間をおいてもう一度お試しください。"}
        </Alert>
      ) : null}
      {displayResult.truncated ? (
        <Alert severity="warning" variant="outlined">
          {getTruncatedResultMessage(sortOrder)}
        </Alert>
      ) : null}
      {displayResult.comparisonTruncated ? (
        <Alert severity="info" variant="outlined">
          前期間比較はデータ量が多いため、一部の履歴をもとに計算しています。
        </Alert>
      ) : null}
    </>
  );
}
