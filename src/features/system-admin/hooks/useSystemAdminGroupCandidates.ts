import { api } from "../../../../convex/_generated/api";
import { useEffect, useState } from "react";
import { useAction } from "convex/react";

export type GroupCandidate = { id: string; name: string; status: string; createdAt: number };
export type SystemAdminGroupCandidateSearchState = "idle" | "loading" | "done" | "error";
type SystemAdminGroupCandidateOutcomeState = Exclude<
  SystemAdminGroupCandidateSearchState,
  "idle" | "loading"
>;

/** activeグループ候補の検索状態と再試行を管理する。 */
export function useSystemAdminGroupCandidates() {
  const searchGroups = useAction(api.systemAdminSearch.searchGroups);
  const [groupQuery, setGroupQuery] = useState("");
  const [candidates, setCandidates] = useState<GroupCandidate[]>([]);
  // 先頭20件で打ち切られたか。0件メッセージの文言に使う（true=先頭に無いだけの可能性）。
  const [candidatesTruncated, setCandidatesTruncated] = useState(false);
  const [candidateOutcome, setCandidateOutcome] = useState<
    { query: string; tick: number; state: SystemAdminGroupCandidateOutcomeState } | undefined
  >();
  const [candidateRetryTick, setCandidateRetryTick] = useState(0);

  useEffect(() => {
    const query = groupQuery.trim();
    if (query.length === 0) return;
    let cancelled = false;
    void searchGroups({
      queryType: "name",
      query: groupQuery,
      paginationOpts: { numItems: 20, cursor: null },
    })
      .then((response) => {
        if (!cancelled) {
          setCandidates(response.page.filter((group) => group.status === "active"));
          setCandidatesTruncated(response.isDone === false);
          setCandidateOutcome({ query: groupQuery, tick: candidateRetryTick, state: "done" });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCandidateOutcome({ query: groupQuery, tick: candidateRetryTick, state: "error" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [groupQuery, searchGroups, candidateRetryTick]);

  const candidateSearch: SystemAdminGroupCandidateSearchState =
    groupQuery.trim().length === 0
      ? "idle"
      : candidateOutcome?.query === groupQuery && candidateOutcome.tick === candidateRetryTick
        ? candidateOutcome.state
        : "loading";

  return {
    groupQuery,
    setGroupQuery,
    // 検索中・失敗時は前の検索語の候補を出さない（現在のクエリに対する結果のみ表示）
    candidates: candidateSearch === "done" ? candidates : [],
    candidatesTruncated: groupQuery.trim().length !== 0 && candidatesTruncated,
    candidateSearch,
    retryCandidateSearch: () => setCandidateRetryTick((tick) => tick + 1),
  };
}
