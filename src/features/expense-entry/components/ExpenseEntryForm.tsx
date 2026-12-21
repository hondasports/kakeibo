import type { Id } from "../../../../convex/_generated/dataModel";
import type { EntryKind } from "../../../../lib/domain/common/entryKind";
import { useState } from "react";
import { Box, Paper, Stack, Tab, Tabs } from "@mui/material";
import type { ExpenseEntryPrefill } from "../types/prefill";
import { focusVisibleInnerOutlineSx } from "../../ui";
import { useExpenseEntryForm } from "../hooks/useExpenseEntryForm";
import { useIncomeEntry } from "../hooks/useIncomeEntry";
import { ExpenseEntryWorkbench } from "./ExpenseEntryWorkbench";
import { IncomeEntryForm } from "./IncomeEntryForm";

interface ExpenseEntryFormProps {
  weekStartDate: string;
  weekEndDate: string;
  todayDate: string;
  categories: Array<{ _id: Id<"categories">; name: string; color: string }>;
  initialEntryDate?: string;
  initialPrefill?: ExpenseEntryPrefill;
  onDateChange?: (date: string) => void;
  onEditStart?: () => void;
  onSaved?: (saved: { date: string }) => void;
  onUndoSuccess?: () => void;
}

export function ExpenseEntryForm({
  weekStartDate,
  weekEndDate,
  todayDate,
  categories,
  initialEntryDate,
  initialPrefill,
  onDateChange,
  onEditStart,
  onSaved,
  onUndoSuccess,
}: ExpenseEntryFormProps) {
  const [entryType, setEntryType] = useState<EntryKind>("expense");
  // 支出はカテゴリ必須、収入はカテゴリ不要。カテゴリ0件では支出タブを無効化して収入だけ使えるようにする
  const expenseUnavailable = categories.length === 0;
  const activeEntryType = expenseUnavailable ? "income" : entryType;
  const expense = useExpenseEntryForm({
    weekStartDate,
    weekEndDate,
    todayDate,
    categories,
    initialEntryDate,
    initialPrefill,
    onDateChange,
    onEditStart,
    onSaved,
    onUndoSuccess,
  });
  const income = useIncomeEntry(expense.date);
  const handleIncomeAmountChange: typeof income.setIncomeAmount = (value) => {
    onEditStart?.();
    income.setIncomeAmount(value);
  };
  const handleIncomeTitleChange: typeof income.setIncomeTitle = (value) => {
    onEditStart?.();
    income.setIncomeTitle(value);
  };

  return (
    <Paper className="paper-panel" elevation={0} sx={{ maxWidth: "100%", minWidth: 0 }}>
      <Box sx={{ maxWidth: "100%", minWidth: 0, p: 2.5 }}>
        <Stack spacing={2.5}>
          <Tabs
            aria-label="支出・収入切り替え"
            value={activeEntryType}
            variant="fullWidth"
            onChange={(_event, value: EntryKind) => setEntryType(value)}
          >
            <Tab
              disabled={expenseUnavailable}
              label="支出"
              sx={focusVisibleInnerOutlineSx}
              value="expense"
            />
            <Tab label="収入" sx={focusVisibleInnerOutlineSx} value="income" />
          </Tabs>

          {activeEntryType === "expense" ? (
            <ExpenseEntryWorkbench
              categories={categories}
              weekEndDate={weekEndDate}
              weekStartDate={weekStartDate}
              {...expense}
            />
          ) : (
            <IncomeEntryForm
              date={expense.date}
              setDate={expense.setDate}
              weekEndDate={weekEndDate}
              weekStartDate={weekStartDate}
              {...income}
              setIncomeAmount={handleIncomeAmountChange}
              setIncomeTitle={handleIncomeTitleChange}
            />
          )}
        </Stack>
      </Box>
    </Paper>
  );
}
