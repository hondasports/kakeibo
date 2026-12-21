import { query } from "../_generated/server";
import { v } from "convex/values";
import { aiExpenseRegistrationModeValidator } from "../aiExpenseDrafts/validators";
import { entryKindValidator, recordTypeValidator } from "../../lib/convex/receipts/validators";

export {
  buildCategoryInfoMap,
  summarizeByCategory,
  summarizeReceipts,
  type CategorySummary,
} from "../../lib/convex/receipts/summaryLib/categoryAggregation";
export {
  getFourWeeksSummaryHandler,
  getLatestRecordDateHandler,
  getWeekSummaryHandler,
  getWeekSummaryWithCategoriesHandler,
  type FourWeeksSummaryData,
  type WeekSummaryWithCategories,
} from "../../lib/convex/receipts/summaryLib/week";
export {
  getMonthSummaryWithCategoriesHandler,
  type MonthlySummaryWithCategories,
} from "../../lib/convex/receipts/summaryLib/monthly";
export {
  getYearSummaryHandler,
  type YearlySummary,
} from "../../lib/convex/receipts/summaryLib/yearly";

import {
  getWeekSummaryHandler,
  getWeekSummaryWithCategoriesHandler,
  getFourWeeksSummaryHandler,
  getLatestRecordDateHandler,
} from "../../lib/convex/receipts/summaryLib/week";
import { getMonthSummaryWithCategoriesHandler } from "../../lib/convex/receipts/summaryLib/monthly";
import { getYearSummaryHandler } from "../../lib/convex/receipts/summaryLib/yearly";
import { categorySummaryValidator } from "../lib/validators";

export const getWeekSummary = query({
  args: {
    weekStartDate: v.string(),
  },
  handler: getWeekSummaryHandler,
});

const incomeListEntryValidator = v.object({
  _id: v.string(),
  date: v.string(),
  type: v.literal("income"),
  bankName: v.optional(v.string()),
  amountYen: v.number(),
  memo: v.optional(v.string()),
  recordType: recordTypeValidator,
});

const receiptWithCategoryValidator = v.object({
  _id: v.string(),
  date: v.string(),
  type: v.optional(entryKindValidator),
  shopName: v.optional(v.string()),
  bankName: v.optional(v.string()),
  amountYen: v.number(),
  categoryId: v.string(),
  categoryName: v.string(),
  categoryColor: v.string(),
  memo: v.optional(v.string()),
  recordType: recordTypeValidator,
  itemName: v.optional(v.string()),
  receiptGroupId: v.optional(v.string()),
  receiptShopName: v.optional(v.string()),
  receiptTotalAmountYen: v.optional(v.number()),
  aiExpenseDraftId: v.optional(v.string()),
  registrationMode: v.optional(aiExpenseRegistrationModeValidator),
});

const monthlySummaryWithCategoriesValidator = v.object({
  count: v.number(),
  totalAmountYen: v.number(),
  totalIncomeYen: v.number(),
  netAmountYen: v.number(),
  incomeCount: v.number(),
  byCategory: v.array(categorySummaryValidator),
  receipts: v.array(receiptWithCategoryValidator),
  incomes: v.array(incomeListEntryValidator),
});

export const getWeekSummaryWithCategories = query({
  args: {
    weekStartDate: v.string(),
  },
  returns: v.object({
    count: v.number(),
    totalAmountYen: v.number(),
    totalIncomeYen: v.number(),
    incomeCount: v.number(),
    byCategory: v.array(categorySummaryValidator),
    prevWeekReceiptCount: v.number(),
    prevWeekTotalAmountYen: v.union(v.number(), v.null()),
    receipts: v.array(receiptWithCategoryValidator),
    incomes: v.array(incomeListEntryValidator),
  }),
  handler: getWeekSummaryWithCategoriesHandler,
});

export const getMonthSummaryWithCategories = query({
  args: {
    month: v.string(),
  },
  returns: monthlySummaryWithCategoriesValidator,
  handler: getMonthSummaryWithCategoriesHandler,
});

export const getFourWeeksSummary = query({
  args: {
    weekStartDate: v.string(),
  },
  handler: getFourWeeksSummaryHandler,
});

export const getLatestRecordDate = query({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: getLatestRecordDateHandler,
});

const yearlyMonthPointValidator = v.object({
  month: v.string(),
  totalAmountYen: v.number(),
  totalIncomeYen: v.number(),
  netAmountYen: v.number(),
  count: v.number(),
  incomeCount: v.number(),
  byCategory: v.array(categorySummaryValidator),
});

const yearlySummaryValidator = v.object({
  year: v.string(),
  totalAmountYen: v.number(),
  totalIncomeYen: v.number(),
  netAmountYen: v.number(),
  count: v.number(),
  incomeCount: v.number(),
  byCategory: v.array(categorySummaryValidator),
  months: v.array(yearlyMonthPointValidator),
});

export const getYearSummary = query({
  args: {
    year: v.string(),
  },
  returns: yearlySummaryValidator,
  handler: getYearSummaryHandler,
});
