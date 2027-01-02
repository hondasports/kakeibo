import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useConvex } from "convex/react";
import { useState } from "react";
import {
  buildExportCsv,
  splitDateRangeIntoMonths,
  type ExportCsvRow,
  type ExportEntryKind,
} from "../../../../lib/domain/export/exportCsv";
import { getMonthEndDate } from "../../../../lib/domain/common/date";
import { getCurrentMonth, getMonthStartDate } from "../../../../lib/domain/common/month";
import { getConvexErrorMessage } from "../../auth";

export type EntryTypeFilter = "all" | ExportEntryKind;
/** 画面側で判定した、利用者がそのまま直せる失敗。 */
class ExportInputError extends Error {}

type ConvexClient = ReturnType<typeof useConvex>;

function currentMonthRange(): { start: string; end: string } {
  const start = getMonthStartDate(getCurrentMonth());
  return { start, end: getMonthEndDate(start) };
}

function downloadCsv(fileName: string, csv: string) {
  // BOM付きUTF-8: Excelで開いたときの文字化けを防ぐ。
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** 1か月分の書き出し行を取得し、上限超過を検出する。 */
async function fetchExportChunk({
  chunk,
  convex,
  entryType,
  expectedGroupId,
}: {
  chunk: { startDate: string; endDate: string };
  convex: ConvexClient;
  entryType: EntryTypeFilter;
  expectedGroupId: Id<"groups"> | undefined;
}) {
  const result = await convex.query(api.dataExport.listExportEntries, {
    startDate: chunk.startDate,
    endDate: chunk.endDate,
    entryType: entryType === "all" ? undefined : entryType,
    expectedGroupId,
  });
  if (result.truncated) {
    throw new ExportInputError(
      `${chunk.startDate.slice(0, 7)} の明細が1か月あたりの上限を超えています。期間を短くして再度お試しください`,
    );
  }
  return result;
}

/** 指定期間を月ごとに取得して書き出し行へ結合する。 */
async function fetchExportRows({
  convex,
  endDate,
  entryType,
  startDate,
}: {
  convex: ConvexClient;
  endDate: string;
  entryType: EntryTypeFilter;
  startDate: string;
}) {
  const rows: ExportCsvRow[] = [];
  const chunks = splitDateRangeIntoMonths(startDate, endDate);
  if (chunks.length === 0)
    throw new ExportInputError("開始日と終了日は実在する日付を指定してください");
  // 1回目の結果の groupId を2回目以降に渡し、書き出し中の
  // グループ切替で別グループの行が混ざらないようにする。
  let expectedGroupId: Id<"groups"> | undefined;
  for (const chunk of chunks) {
    const result = await fetchExportChunk({ chunk, convex, entryType, expectedGroupId });
    expectedGroupId ??= result.groupId;
    rows.push(...result.rows);
  }
  return rows;
}

/** CSV書き出しの期間・対象・実行状態を管理する。 */
export function useExportCsv() {
  const convex = useConvex();
  const [range] = useState(currentMonthRange);
  const [startDate, setStartDate] = useState(range.start);
  const [endDate, setEndDate] = useState(range.end);
  const [entryType, setEntryType] = useState<EntryTypeFilter>("all");
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");

  const rangeInvalid = Boolean(startDate && endDate && startDate > endDate);
  const canRun = startDate !== "" && endDate !== "" && !rangeInvalid && !isExporting;

  const handleExport = async () => {
    setError("");
    setDoneMessage("");
    setIsExporting(true);
    try {
      const rows = await fetchExportRows({ convex, endDate, entryType, startDate });
      if (rows.length === 0) {
        setDoneMessage("指定期間の明細はありませんでした");
        return;
      }
      const fileName = `suzumemo-export-${startDate.replaceAll("-", "")}-${endDate.replaceAll("-", "")}.csv`;
      downloadCsv(fileName, buildExportCsv(rows));
      setDoneMessage(`${rows.length}件を${fileName}として保存しました`);
    } catch (cause) {
      setError(
        cause instanceof ExportInputError
          ? cause.message
          : getConvexErrorMessage(cause, "データの書き出しに失敗しました"),
      );
    } finally {
      setIsExporting(false);
    }
  };

  return {
    canRun,
    doneMessage,
    endDate,
    entryType,
    error,
    handleExport,
    isExporting,
    rangeInvalid,
    setEndDate,
    setEntryType,
    setStartDate,
    startDate,
  };
}
