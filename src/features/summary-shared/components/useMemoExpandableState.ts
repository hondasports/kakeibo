import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  memoNeedsCollapseByLayout,
  memoNeedsCollapseByLineCount,
} from "../utils/memoExpandableTextUtils";

function measureMemoNeedsCollapse(measureElement: HTMLSpanElement): boolean {
  const lineHeight = parseFloat(getComputedStyle(measureElement).lineHeight);
  return memoNeedsCollapseByLayout(measureElement.scrollHeight, lineHeight);
}

/** メモ本文の折りたたみ可否と開閉状態を管理する。 */
export function useMemoExpandableState({
  displayText,
  memo,
}: {
  displayText: string;
  memo: string;
}) {
  const needsCollapseByLines = memoNeedsCollapseByLineCount(displayText);
  const [expanded, setExpanded] = useState(false);
  const [needsCollapse, setNeedsCollapse] = useState(needsCollapseByLines);
  const measureRef = useRef<HTMLSpanElement>(null);
  const contentId = useId();

  const [prevMemo, setPrevMemo] = useState(memo);
  if (prevMemo !== memo) {
    setPrevMemo(memo);
    setExpanded(false);
  }

  if (needsCollapseByLines && !needsCollapse) {
    setNeedsCollapse(true);
  }

  useLayoutEffect(() => {
    if (needsCollapseByLines) {
      return;
    }

    const measureElement = measureRef.current;
    if (!measureElement) {
      return;
    }

    const updateNeedsCollapse = () => {
      const nextNeedsCollapse = measureMemoNeedsCollapse(measureElement);
      setNeedsCollapse((current) => (current === nextNeedsCollapse ? current : nextNeedsCollapse));
    };

    queueMicrotask(updateNeedsCollapse);

    window.addEventListener("resize", updateNeedsCollapse);
    return () => {
      window.removeEventListener("resize", updateNeedsCollapse);
    };
  }, [displayText, needsCollapseByLines]);

  return {
    contentId,
    expanded,
    measureRef,
    needsCollapse,
    needsCollapseByLines,
    setExpanded,
  };
}
