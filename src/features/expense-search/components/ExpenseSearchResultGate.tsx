import type { ReactNode } from "react";
import { Alert, Button } from "@mui/material";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx, SuzumemoLoadingState } from "../../ui";
import type { ExpenseSearchFormValidation } from "../lib/searchParams";

type ExpenseSearchResultGateProps = {
  appliedValidation: ExpenseSearchFormValidation;
  displayResult: ExpenseSearchResult | null;
  searchError: Error | null;
  retrySearch: () => void;
  children: ReactNode;
};

/** 検索結果を表示できるまで、検証エラー・取得エラー・読み込み状態を代わりに表示する。 */
export function ExpenseSearchResultGate({
  appliedValidation,
  displayResult,
  searchError,
  retrySearch,
  children,
}: ExpenseSearchResultGateProps) {
  if (appliedValidation.formError !== null) {
    return (
      <Alert severity="error" variant="outlined">
        {appliedValidation.formError}
      </Alert>
    );
  }
  if (!appliedValidation.ok) {
    return (
      <Alert severity="error" variant="outlined">
        {Array.from(new Set(Object.values(appliedValidation.fieldErrors))).join("、")}
      </Alert>
    );
  }
  if (displayResult === null && searchError !== null) {
    return (
      <Alert
        action={
          <Button
            color="inherit"
            onClick={retrySearch}
            size="small"
            sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
          >
            再試行
          </Button>
        }
        severity="error"
        variant="outlined"
      >
        履歴検索に失敗しました。時間をおいてもう一度お試しください。
      </Alert>
    );
  }
  if (displayResult === null) {
    return (
      <SuzumemoLoadingState
        label="履歴検索結果を読み込み中"
        message="支出と収入を検索しています…"
        variant="page"
      />
    );
  }
  return <>{children}</>;
}
