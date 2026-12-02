import { Stack } from "@mui/material";
import {
  MemoContentText,
  MemoExpandToggleButton,
  MemoMeasureText,
  memoTypographySx,
} from "./MemoExpandableTextParts";
import { useMemoExpandableState } from "./useMemoExpandableState";

/** メモ種別に応じた本文の見た目を返す。 */
function getMemoPresentation({ displayText, isItem }: { displayText: string; isItem: boolean }) {
  return {
    color: isItem ? "text.primary" : "text.secondary",
    displayText,
    isItem,
    textSx: isItem
      ? { ...memoTypographySx, fontWeight: 700, overflowWrap: "anywhere" as const }
      : memoTypographySx,
    variant: isItem ? ("body1" as const) : ("caption" as const),
  };
}

/**
 * 支出一覧のメモ表示。3行以上（改行または折り返し）のときだけ「もっと見る / 閉じる」を出す。
 * 文字数での slice は使わないため、絵文字・結合文字もそのまま全文を描画する。
 */
export function MemoExpandableText({
  memo,
  kind = "memo",
  prefix = "",
}: {
  memo: string;
  kind?: "memo" | "item";
  prefix?: string;
}) {
  const isItem = kind === "item";
  const displayText = `${prefix}${memo}`;
  const state = useMemoExpandableState({ displayText, memo });
  const presentation = getMemoPresentation({ displayText, isItem });

  return (
    <Stack
      data-testid={isItem ? "item-expandable-text" : "memo-expandable-text"}
      spacing={0.25}
      sx={{ mt: isItem ? 0 : 0.5, maxWidth: "100%", minWidth: 0, position: "relative" }}
    >
      {!state.needsCollapseByLines && (
        <MemoMeasureText measureRef={state.measureRef} presentation={presentation} />
      )}
      <MemoContentText
        contentId={state.contentId}
        expanded={state.expanded}
        memo={memo}
        needsCollapse={state.needsCollapse}
        presentation={presentation}
      />
      {state.needsCollapse && (
        <MemoExpandToggleButton
          contentId={state.contentId}
          expanded={state.expanded}
          isItem={isItem}
          onToggle={() => state.setExpanded((current) => !current)}
        />
      )}
    </Stack>
  );
}
