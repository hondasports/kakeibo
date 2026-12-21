import { resolveActiveLink } from "../../domain/lineLink/activeLink";
/**
 * LINE サマリ応答の組み立てユースケース。
 * コマンド解析→グループ解決→週次集計→応答文生成の分岐順序はベースと同一。
 */
import { MAX_CATEGORIES_PER_GROUP } from "../../domain/categories/defaults";
import { getTodayDateStringInJapan } from "../../domain/common/date";
import { isGroupDeleted } from "../../domain/groups/lifecycle";
import type { GroupReadRepository } from "../../domain/groups/groupRepository";
import type { UserSettingsRepository } from "../../domain/users/userSettingsRepository";
import type { LineActiveGroupResolver } from "../../domain/lineWebhook/activeGroupResolver";
import type { LineAccountLinkReader } from "../../domain/lineLink/accountLinkStore";
import type { LineSummaryDataReader } from "../../domain/lineWebhook/summaryDataReader";
import type { SummaryReplyJobArgs } from "../../domain/lineWebhook/scheduler";
import { LINE_UNLINKED_GUIDANCE_MESSAGE } from "../../domain/lineWebhook/reply";
import { parseLineSummaryCommand, resolveCategoryLookup } from "../../domain/lineSummary/commands";
import type { LineReplyKind } from "../../domain/lineSummary/quickReply";
import {
  LINE_HELP_MESSAGE,
  LINE_NO_GROUP_MESSAGE,
  LINE_RECEIPT_GUIDE_MESSAGE,
  LINE_UNRESOLVED_GROUP_MESSAGE,
  formatCategoryReply,
  formatWeekCategoriesReply,
  formatWeekExpenseReply,
  formatWeekIncomeReply,
  formatWeekSummaryReply,
  formatWeekTrendReply,
} from "../../domain/lineSummary/reply";
import {
  calculateRelativeWeekStartDate,
  calculateWeekStartDate,
} from "../../domain/week/weekDates";
import { summarizeByCategory, summarizeReceipts } from "../../domain/receipt/summary";
import { getPreviousWeekComparison } from "../receipts/summaries";

export type BuildSummaryReplyDeps = {
  accountLinks: LineAccountLinkReader;
  activeGroup: LineActiveGroupResolver;
  groups: GroupReadRepository;
  userSettings: UserSettingsRepository;
  summaryData: LineSummaryDataReader;
};

async function loadWeekSummary(
  deps: BuildSummaryReplyDeps,
  groupId: string,
  weekStartDate: string,
) {
  const receipts = await deps.summaryData.getWeekSpendingEntries(groupId, weekStartDate);
  const previousWeekComparison = await getPreviousWeekComparison(
    deps.summaryData,
    groupId,
    weekStartDate,
  );
  const categoryIds = Array.from(new Set(receipts.map((receipt) => receipt.categoryId)));
  const categoryInfoMap = await deps.summaryData.buildCategoryInfoMap(groupId, categoryIds);
  const { count, totalAmountYen } = summarizeReceipts(receipts);
  const incomeEntries = await deps.summaryData.getWeekIncomeEntries(groupId, weekStartDate);
  return {
    weekStartDate,
    expenseCount: count,
    expenseTotalYen: totalAmountYen,
    incomeCount: incomeEntries.length,
    incomeTotalYen: incomeEntries.reduce((sum, entry) => sum + entry.amountYen, 0),
    prevWeekTotalAmountYen: previousWeekComparison.prevWeekTotalAmountYen,
    byCategory: summarizeByCategory(receipts, categoryInfoMap),
  };
}

async function loadTrendWeeks(deps: BuildSummaryReplyDeps, groupId: string, weekStartDate: string) {
  const weeks = [];
  for (let i = 3; i >= 0; i -= 1) {
    const targetWeekStartDate = calculateRelativeWeekStartDate(weekStartDate, -i);
    const receipts = await deps.summaryData.getWeekSpendingEntries(groupId, targetWeekStartDate);
    const { totalAmountYen } = summarizeReceipts(receipts);
    weeks.push({ weekStartDate: targetWeekStartDate, totalAmountYen });
  }
  return weeks;
}

function reply(replyKind: LineReplyKind, replyText: string) {
  return { replyKind, replyText };
}

/** 実行中の連携が、この応答jobの対象linkと一致するか確認する。 */
async function hasMatchingActiveLineLink(
  deps: BuildSummaryReplyDeps,
  args: Omit<SummaryReplyJobArgs, "replyToken">,
) {
  const activeLinks = await deps.accountLinks.listActiveByUserId(args.userId, 2);
  const resolution = resolveActiveLink(activeLinks);
  return !(
    resolution.kind !== "single" ||
    resolution.link.id !== args.linkId ||
    resolution.link.userId !== args.userId ||
    resolution.link.lineUserId !== args.lineUserId
  );
}

type SummaryGroupResolution =
  | { kind: "group"; groupId: string }
  | { kind: "reply"; replyKind: LineReplyKind; replyText: string };

/** active groupと削除状態を解決し、応答可能なgroupだけを返す。 */
async function resolveSummaryGroup(
  deps: BuildSummaryReplyDeps,
  userId: string,
): Promise<SummaryGroupResolution> {
  const groupResolution = await deps.activeGroup.resolve(userId);
  if (groupResolution.status === "no_group") {
    return { kind: "reply", ...reply("no_group", LINE_NO_GROUP_MESSAGE) };
  }
  if (groupResolution.status === "unresolved") {
    return { kind: "reply", ...reply("unresolved", LINE_UNRESOLVED_GROUP_MESSAGE) };
  }

  const group = await deps.groups.get(groupResolution.groupId);
  if (group === null || isGroupDeleted(group)) {
    return { kind: "reply", ...reply("no_group", LINE_NO_GROUP_MESSAGE) };
  }
  return { kind: "group", groupId: groupResolution.groupId };
}

/** ユーザー設定の週開始曜日から今週の集計を読む。 */
async function loadCurrentWeekSummary(
  deps: BuildSummaryReplyDeps,
  groupId: string,
  userId: string,
  nowMs: number,
) {
  const weekStartDay = await deps.userSettings.resolveWeeklyStartDay(userId);
  const today = getTodayDateStringInJapan(nowMs);
  const weekStartDate = calculateWeekStartDate(today, weekStartDay);
  const weekSummary = await loadWeekSummary(deps, groupId, weekStartDate);
  return { weekStartDate, weekSummary };
}

/** 週次支出・収入・カテゴリ内訳コマンドの応答文を作る。 */
function buildBasicWeekCommandReply(
  command: ReturnType<typeof parseLineSummaryCommand>,
  weekSummary: Awaited<ReturnType<typeof loadWeekSummary>>,
) {
  if (command.type === "week_expense") {
    return reply("week_expense", formatWeekExpenseReply(weekSummary));
  }
  if (command.type === "week_income") {
    return reply("week_income", formatWeekIncomeReply(weekSummary));
  }
  if (command.type === "week_categories") {
    return reply("week_categories", formatWeekCategoriesReply(weekSummary));
  }
  return null;
}

/** カテゴリ指定コマンドに一致するカテゴリの週次応答文を作る。 */
async function buildCategoryLookupReply(
  deps: BuildSummaryReplyDeps,
  command: Extract<ReturnType<typeof parseLineSummaryCommand>, { type: "category_lookup" }>,
  groupId: string,
  weekSummary: Awaited<ReturnType<typeof loadWeekSummary>>,
) {
  const categories = await deps.summaryData.listActiveCategories(groupId, MAX_CATEGORIES_PER_GROUP);
  const category = resolveCategoryLookup(command.name, categories);
  if (category === undefined) {
    return reply("help", LINE_HELP_MESSAGE);
  }
  const matched = weekSummary.byCategory.find((entry) => entry.categoryId === category.id);
  return reply("category_lookup", formatCategoryReply(weekSummary, category.name, matched));
}

export async function buildSummaryReply(
  deps: BuildSummaryReplyDeps,
  args: Omit<SummaryReplyJobArgs, "replyToken">,
): Promise<{ replyText: string; replyKind: LineReplyKind }> {
  if (!(await hasMatchingActiveLineLink(deps, args))) {
    return reply("unlinked", LINE_UNLINKED_GUIDANCE_MESSAGE);
  }

  const command = parseLineSummaryCommand(args.messageText);
  if (command.type === "help") {
    return reply("help", LINE_HELP_MESSAGE);
  }
  if (command.type === "receipt_guide") {
    return reply("receipt_guide", LINE_RECEIPT_GUIDE_MESSAGE);
  }

  const groupResolution = await resolveSummaryGroup(deps, args.userId);
  if (groupResolution.kind === "reply") {
    return { replyKind: groupResolution.replyKind, replyText: groupResolution.replyText };
  }

  const { weekStartDate, weekSummary } = await loadCurrentWeekSummary(
    deps,
    groupResolution.groupId,
    args.userId,
    args.nowMs,
  );
  const basicReply = buildBasicWeekCommandReply(command, weekSummary);
  if (basicReply) {
    return basicReply;
  }
  if (command.type === "week_trend") {
    const weeks = await loadTrendWeeks(deps, groupResolution.groupId, weekStartDate);
    return reply("week_trend", formatWeekTrendReply({ weeks }));
  }
  if (command.type === "category_lookup") {
    return await buildCategoryLookupReply(deps, command, groupResolution.groupId, weekSummary);
  }

  return reply("week_summary", formatWeekSummaryReply(weekSummary));
}
