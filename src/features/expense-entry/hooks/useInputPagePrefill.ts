import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { ExpenseEntryPrefill } from "../types/prefill";

/** 複写prefillを初回だけ保持し、フォーム側で消費できたかを管理する。 */
export function useInputPagePrefill({
  categoriesLoaded,
  weekSessionReady,
}: {
  categoriesLoaded: boolean;
  weekSessionReady: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  // 複写内容は1回だけ適用する。フォームが非同期データの到着後に
  // マウントされても失われないよう初回レンダー時点で捕捉し、
  // location.state は消して週移動等の再マウントでの再適用を防ぐ。
  const [initialPrefill] = useState(
    () => (location.state as { prefill?: ExpenseEntryPrefill } | null)?.prefill,
  );
  const [prefillApplied, setPrefillApplied] = useState(false);
  useEffect(() => {
    if (initialPrefill !== undefined) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // フォームが一度マウントしたら複写内容を消費済みにする。
  // 週移動でフォームが再マウントされても保存済みの内容を再適用しないため。
  useEffect(() => {
    if (initialPrefill !== undefined && categoriesLoaded && weekSessionReady) {
      // 非同期データの到着を待って消費済みに latch する正当な effect 同期。
      // render 中の setState へ変えると初回 commit が破棄され、フォームが
      // prefill を受け取る前に prefillApplied だけが先に立って適用が一度も行われない。
      // oxlint-disable-next-line react/set-state-in-effect
      setPrefillApplied(true);
    }
  }, [initialPrefill, categoriesLoaded, weekSessionReady]);

  return { initialPrefill, prefillApplied };
}
