import type { DraftRegistrationItem } from "./registrationItems";

export class ReconcileExpenseEntriesDomainError extends Error {}

/** 調整対象として必要な既存エントリの形状。 */
type ReconcilableExpenseEntry = {
  _id: string;
  categoryId?: string;
};

type ExpenseEntryPatchFields = {
  date: string;
  amount: number;
  categoryId: string;
  title: string;
  memo?: string;
  entryType: "expense";
  source: "ai_suggested";
  updatedAt: number;
};

type ExpenseEntryInsertFields = {
  groupId: string;
  createdByUserId: string;
  aiExpenseDraftId: string;
  date: string;
  amount: number;
  categoryId: string;
  title: string;
  memo?: string;
  entryType: "expense";
  source: "ai_suggested";
  createdAt: number;
  updatedAt: number;
};

type ExpenseEntryReconciliationOp =
  | { kind: "patch"; entryId: string; categoryId: string; fields: ExpenseEntryPatchFields }
  | { kind: "insert"; categoryId: string; fields: ExpenseEntryInsertFields };

type ExpenseEntryReconciliationPlan = {
  /** 明細と同順の適用ops。infraは各op適用前にカテゴリ検証を行う。 */
  ops: ExpenseEntryReconciliationOp[];
  /** ops適用後に削除する既存エントリID。 */
  deleteIds: string[];
};

const MAX_RECONCILED_ENTRIES = 100;

type PlanExpenseEntryReconciliationArgs = {
  existing: ReconcilableExpenseEntry[];
  items: DraftRegistrationItem[];
  draftId: string;
  draftDate: string;
  groupId: string;
  userId: string;
  memoUpdate?: { value?: string };
  now: number;
};

/** カテゴリ一致を優先して再利用できる既存エントリを探す。 */
function findReusableEntry(
  existing: ReconcilableExpenseEntry[],
  retainedIds: Set<string>,
  categoryId: string,
) {
  return (
    existing.find((entry) => entry.categoryId === categoryId && !retainedIds.has(entry._id)) ??
    existing.find((entry) => !retainedIds.has(entry._id))
  );
}

/** 既存エントリを再利用するpatch操作を組み立てる。 */
function buildPatchOp(
  entry: ReconcilableExpenseEntry,
  item: DraftRegistrationItem,
  args: PlanExpenseEntryReconciliationArgs,
): ExpenseEntryReconciliationOp {
  return {
    kind: "patch",
    entryId: entry._id,
    categoryId: item.categoryId,
    fields: {
      date: args.draftDate,
      amount: item.amountYen,
      categoryId: item.categoryId,
      title: item.itemName,
      ...(args.memoUpdate === undefined ? {} : { memo: args.memoUpdate.value }),
      entryType: "expense",
      source: "ai_suggested",
      updatedAt: args.now,
    },
  };
}

/** 再利用できない明細のinsert操作を組み立てる。 */
function buildInsertOp(
  item: DraftRegistrationItem,
  args: PlanExpenseEntryReconciliationArgs,
): ExpenseEntryReconciliationOp {
  return {
    kind: "insert",
    categoryId: item.categoryId,
    fields: {
      groupId: args.groupId,
      createdByUserId: args.userId,
      aiExpenseDraftId: args.draftId,
      date: args.draftDate,
      amount: item.amountYen,
      categoryId: item.categoryId,
      title: item.itemName,
      ...(args.memoUpdate?.value === undefined ? {} : { memo: args.memoUpdate.value }),
      entryType: "expense",
      source: "ai_suggested",
      createdAt: args.now,
      updatedAt: args.now,
    },
  };
}

/** 明細ごとのpatch/insert操作を計画し、再利用した既存エントリを記録する。 */
function planUpsertOps(
  args: PlanExpenseEntryReconciliationArgs,
  retainedIds: Set<string>,
): ExpenseEntryReconciliationOp[] {
  const ops: ExpenseEntryReconciliationOp[] = [];
  for (const item of args.items) {
    const reusable = findReusableEntry(args.existing, retainedIds, item.categoryId);
    if (reusable) {
      retainedIds.add(reusable._id);
      ops.push(buildPatchOp(reusable, item, args));
      continue;
    }
    ops.push(buildInsertOp(item, args));
  }
  return ops;
}

/**
 * 下書きに紐づく支出エントリの upsert/delete 計画を立てる。
 * 既存エントリはカテゴリ一致を優先して再利用し、残りは削除する。
 */
export function planExpenseEntryReconciliation(
  args: PlanExpenseEntryReconciliationArgs,
): ExpenseEntryReconciliationPlan {
  if (args.existing.length > MAX_RECONCILED_ENTRIES) {
    throw new ReconcileExpenseEntriesDomainError(
      "Too many expense entries are linked to this draft",
    );
  }

  const retainedIds = new Set<string>();
  const ops = planUpsertOps(args, retainedIds);

  // resultIds は patched（=retained）+ 新規 insert なので、既存エントリに対して
  // 「retained でない」だけで削除対象と一致する。
  const deleteIds = args.existing
    .filter((entry) => !retainedIds.has(entry._id))
    .map((entry) => entry._id);

  return { ops, deleteIds };
}
