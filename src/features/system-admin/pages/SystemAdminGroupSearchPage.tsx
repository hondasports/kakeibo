import { api } from "../../../../convex/_generated/api";
import { useAction } from "convex/react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Typography } from "@mui/material";
import {
  SystemAdminEmptyState,
  SystemAdminErrorState,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminPageFrame,
} from "./SystemAdminPageFrame";
import type { GroupSearchItem, PageResult } from "../types";
import { displayLabel, groupStatusLabels } from "../lib/displayLabels";
import type { GroupSearchType } from "../../../../lib/domain/systemAdmin/searchQuery";
import { useSystemAdminPagedSearch } from "./useSystemAdminPagedSearch";
import {
  SystemAdminInitialSearchLoading,
  SystemAdminSearchForm,
  SystemAdminSearchResults,
} from "./SystemAdminSearchSections";

/** グループ検索結果1件を台帳行で表示する。 */
function GroupSearchResultRow({ group }: { group: GroupSearchItem }) {
  return (
    <SystemAdminLedgerRow key={group.id}>
      <SystemAdminLedgerRowHeading>{group.name}</SystemAdminLedgerRowHeading>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
        groupId: {group.id}
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        状態: {displayLabel(groupStatusLabels, group.status)}
      </Typography>
      <Box sx={{ mt: 0.5 }}>
        <Button component={RouterLink} size="small" to={`/admin/groups/${group.id}`}>
          詳細を見る
        </Button>
      </Box>
    </SystemAdminLedgerRow>
  );
}

export function SystemAdminGroupSearchPage() {
  const searchGroups = useAction(api.systemAdminSearch.searchGroups);
  const search = useSystemAdminPagedSearch<GroupSearchItem, GroupSearchType>({
    initialQueryType: "name",
    search: async (args) => (await searchGroups(args)) as PageResult<GroupSearchItem>,
  });
  const {
    cursor,
    cursorHistory,
    error,
    goToPrevPage,
    isLoading,
    query,
    queryType,
    result,
    retryFailedRequest,
    runSearch,
    setQuery,
    setQueryType,
    startNewSearch,
  } = search;

  return (
    <SystemAdminPageFrame
      description="家計データを含まないグループ管理情報を検索します。"
      title="グループ検索"
    >
      <SystemAdminSearchForm
        inputLabel="グループ検索"
        inputName="group-search"
        isLoading={isLoading}
        onQueryChange={setQuery}
        onQueryTypeChange={setQueryType}
        onSubmit={startNewSearch}
        options={[
          { value: "name", label: "グループ名" },
          { value: "groupId", label: "groupId" },
        ]}
        query={query}
        queryType={queryType}
        selectLabelId="system-admin-group-query-type-label"
      />
      {error ? <SystemAdminErrorState onRetry={retryFailedRequest} /> : null}
      {result ? (
        <SystemAdminSearchResults
          cursorHistory={cursorHistory}
          emptyState={
            <SystemAdminEmptyState message="一致するグループはありません。検索条件を確認してください。" />
          }
          isLoading={isLoading}
          listLabel="グループ検索結果"
          onNextPage={() => void runSearch(result.continueCursor, { push: cursor })}
          onPrevPage={goToPrevPage}
          renderItem={(group) => <GroupSearchResultRow key={group.id} group={group} />}
          result={result}
        />
      ) : isLoading ? (
        <SystemAdminInitialSearchLoading />
      ) : null}
      <Alert severity="info" variant="outlined">
        表示されるのはグループ名、groupId、状態などの管理情報だけです。
      </Alert>
    </SystemAdminPageFrame>
  );
}
