import { useEffect, useRef } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Box } from "@mui/material";
import {
  AiExpenseQueuePanelProvider,
  QueuePanelActive,
  QueuePanelDialogs,
  QueuePanelHeader,
  QueuePanelRegistered,
} from "../../ai-expense-queue";
import type { useExpenseEntryForm } from "../hooks/useExpenseEntryForm";
import {
  ExpenseEntryInputFields,
  ExpenseEntrySuccessSnackbar,
  ExpenseEntryWorkbenchDialogs,
} from "./ExpenseEntryWorkbenchSections";
import { useExpenseEntryFavorites } from "./useExpenseEntryFavorites";

export type ExpenseEntryWorkbenchProps = {
  weekStartDate: string;
  weekEndDate: string;
  categories: Array<{ _id: Id<"categories">; name: string; color: string }>;
} & ReturnType<typeof useExpenseEntryForm>;

/** 支出入力ワークベンチ全体を組み立てる。 */
export function ExpenseEntryWorkbench(props: ExpenseEntryWorkbenchProps) {
  const shopNameInputRef = useRef<HTMLInputElement>(null);
  const handledSaveCountRef = useRef(props.saveCount);
  const sourceAmountNum = parseInt(props.sourceAmount || "0", 10) || 0;

  useEffect(() => {
    if (props.saveCount === handledSaveCountRef.current || props.isMultiMode) {
      return;
    }
    handledSaveCountRef.current = props.saveCount;
    shopNameInputRef.current?.focus();
  }, [props.saveCount, props.isMultiMode]);
  const favorites = useExpenseEntryFavorites({
    applyEntryPrefill: props.applyEntryPrefill,
    currentCategoryId: props.items[0]?.categoryId ?? "",
    isMultiMode: props.isMultiMode,
    memo: props.memo,
    shopName: props.shopName,
    sourceAmountNum,
  });

  return (
    <AiExpenseQueuePanelProvider categories={props.categories}>
      <Box className="input-workbench-container">
        <Box className="input-workbench input-workbench--expense">
          <QueuePanelHeader
            className="input-workbench-queue-header ai-expense-queue"
            component="section"
          />
          <QueuePanelActive className="input-workbench-queue-active input-workbench-queue-block" />

          <form className="input-workbench-form" noValidate onSubmit={props.handleSubmit}>
            <ExpenseEntryInputFields
              favorites={favorites}
              props={props}
              shopNameInputRef={shopNameInputRef}
              sourceAmountNum={sourceAmountNum}
            />
          </form>

          <QueuePanelRegistered className="input-workbench-queue-registered input-workbench-queue-block" />
          <QueuePanelDialogs categories={props.categories} />
        </Box>
      </Box>

      <ExpenseEntryWorkbenchDialogs favorites={favorites} props={props} />
      <ExpenseEntrySuccessSnackbar props={props} />
    </AiExpenseQueuePanelProvider>
  );
}
