import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  SystemAdminEmptyState,
  SystemAdminErrorState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";
import type { UserSearchItem } from "../types";
import type { UserSearchType } from "../../../../lib/domain/systemAdmin/searchQuery";

type SystemAdminManagementSearchProps = {
  searchType: UserSearchType;
  searchQuery: string;
  searching: boolean;
  hasSearched: boolean;
  searchError: boolean;
  candidates: UserSearchItem[];
  candidatesTruncated: boolean;
  onSearchTypeChange: (type: UserSearchType) => void;
  onSearchQueryChange: (query: string) => void;
  onSearch: () => void;
  onRetry: () => void;
  onGrant: (candidate: UserSearchItem) => void;
  isSelf: (target: UserSearchItem) => boolean;
};

/** 付与候補1件を台帳行で表示する。 */
function CandidateRow({
  candidate,
  isSelf,
  onGrant,
}: {
  candidate: UserSearchItem;
  isSelf: (target: UserSearchItem) => boolean;
  onGrant: (candidate: UserSearchItem) => void;
}) {
  const self = isSelf(candidate);
  return (
    <SystemAdminLedgerRow>
      <SystemAdminLedgerRowHeading>{candidate.displayName}</SystemAdminLedgerRowHeading>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {candidate.email ?? "メールアドレス未登録"}
      </Typography>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
        userId: {candidate.userId}
      </Typography>
      <Box sx={{ mt: 0.5 }}>
        <Button disabled={self} onClick={() => onGrant(candidate)} size="small" variant="outlined">
          {self ? "自分自身は付与できません" : "このユーザーに管理者権限を付与"}
        </Button>
      </Box>
      {self ? (
        <Typography sx={{ color: "text.secondary" }} variant="caption">
          自分自身は操作対象にできません。
        </Typography>
      ) : null}
    </SystemAdminLedgerRow>
  );
}

export function SystemAdminManagementSearch({
  searchType,
  searchQuery,
  searching,
  hasSearched,
  searchError,
  candidates,
  candidatesTruncated,
  onSearchTypeChange,
  onSearchQueryChange,
  onSearch,
  onRetry,
  onGrant,
  isSelf,
}: SystemAdminManagementSearchProps) {
  return (
    <>
      <SystemAdminSection title="付与候補の検索">
        <Box
          component="form"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
        >
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={2}
            sx={{ alignItems: { md: "flex-end" } }}
          >
            <FormControl sx={{ minWidth: 150 }}>
              <InputLabel id="system-admin-search-type-label">検索対象</InputLabel>
              <Select
                label="検索対象"
                labelId="system-admin-search-type-label"
                value={searchType}
                onChange={(event) => onSearchTypeChange(event.target.value as UserSearchType)}
              >
                <MenuItem value="displayName">表示名</MenuItem>
                <MenuItem value="email">メールアドレス</MenuItem>
                <MenuItem value="userId">userId</MenuItem>
              </Select>
            </FormControl>
            <TextField
              autoComplete="off"
              fullWidth
              helperText="未入力で検索すると新しい順の候補を表示します（最大10件）"
              label="付与対象を検索"
              name="system-admin-user-search"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
            />
            <Button disabled={searching} type="submit" variant="contained">
              {searching ? <CircularProgress aria-label="検索中" size={20} /> : "候補を検索"}
            </Button>
          </Stack>
        </Box>
      </SystemAdminSection>
      {searchError ? <SystemAdminErrorState onRetry={onRetry} /> : null}
      {candidatesTruncated ? (
        <Alert severity="info" variant="outlined">
          10件まで表示しています。対象が見つからない場合は検索条件を絞ってください。
        </Alert>
      ) : null}
      {candidates.length > 0 ? (
        <SystemAdminSection title="付与候補">
          <SystemAdminLedgerList label="管理者付与候補">
            {candidates.map((candidate) => (
              <CandidateRow
                candidate={candidate}
                isSelf={isSelf}
                key={candidate.id}
                onGrant={onGrant}
              />
            ))}
          </SystemAdminLedgerList>
        </SystemAdminSection>
      ) : hasSearched && !searching && !searchError ? (
        <SystemAdminEmptyState message="一致するユーザーはありません。検索条件を確認してください。" />
      ) : null}
    </>
  );
}
