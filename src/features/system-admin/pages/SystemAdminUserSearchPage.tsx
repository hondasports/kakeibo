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
import type { PageResult, UserSearchItem } from "../types";
import type { UserSearchType } from "../../../../lib/domain/systemAdmin/searchQuery";
import { useSystemAdminPagedSearch } from "./useSystemAdminPagedSearch";
import {
  SystemAdminInitialSearchLoading,
  SystemAdminSearchForm,
  SystemAdminSearchResults,
} from "./SystemAdminSearchSections";

/** ユーザー検索結果1件を台帳行で表示する。 */
function UserSearchResultRow({ user }: { user: UserSearchItem }) {
  return (
    <SystemAdminLedgerRow key={user.id}>
      <SystemAdminLedgerRowHeading>{user.displayName}</SystemAdminLedgerRowHeading>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {user.email ?? "メールアドレス未登録"}
      </Typography>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
        userId: {user.userId}
      </Typography>
      <Box sx={{ mt: 0.5 }}>
        <Button component={RouterLink} size="small" to={`/admin/users/${user.id}`}>
          詳細を見る
        </Button>
      </Box>
    </SystemAdminLedgerRow>
  );
}

export function SystemAdminUserSearchPage() {
  const searchUsers = useAction(api.systemAdminSearch.searchUsers);
  const search = useSystemAdminPagedSearch<UserSearchItem, UserSearchType>({
    initialQueryType: "displayName",
    search: async (args) => (await searchUsers(args)) as PageResult<UserSearchItem>,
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
      description="家計データを含まないユーザー管理情報を検索します。"
      title="ユーザー検索"
    >
      <SystemAdminSearchForm
        inputLabel="ユーザー検索"
        inputName="user-search"
        isLoading={isLoading}
        onQueryChange={setQuery}
        onQueryTypeChange={setQueryType}
        onSubmit={startNewSearch}
        options={[
          { value: "displayName", label: "表示名" },
          { value: "email", label: "メールアドレス" },
          { value: "userId", label: "userId" },
        ]}
        query={query}
        queryType={queryType}
        selectLabelId="system-admin-user-query-type-label"
      />
      {error ? <SystemAdminErrorState onRetry={retryFailedRequest} /> : null}
      {result ? (
        <SystemAdminSearchResults
          cursorHistory={cursorHistory}
          emptyState={
            <SystemAdminEmptyState message="一致するユーザーはありません。検索条件を確認してください。" />
          }
          isLoading={isLoading}
          listLabel="ユーザー検索結果"
          onNextPage={() => void runSearch(result.continueCursor, { push: cursor })}
          onPrevPage={goToPrevPage}
          renderItem={(user) => <UserSearchResultRow key={user.id} user={user} />}
          result={result}
        />
      ) : isLoading ? (
        <SystemAdminInitialSearchLoading />
      ) : null}
      <Alert severity="info" variant="outlined">
        表示されるのは表示名、メールアドレス、userId、所属グループ識別子などの管理情報だけです。
      </Alert>
    </SystemAdminPageFrame>
  );
}
