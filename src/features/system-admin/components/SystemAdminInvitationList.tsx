import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { SERVICE_INVITATION_STATUSES } from "../../../../lib/domain/systemAdmin/serviceInvitation";
import { formatDateTimeForDisplay } from "../../../utils/date";
import {
  INVITATION_PAGE_SIZE,
  type InvitationStatusFilter,
  type ServiceInvitationItem,
} from "../hooks/useSystemAdminInvitations";
import {
  displayLabel,
  emailJobStatusLabels,
  invitationOriginLabels,
  invitationStatusLabels,
} from "../lib/displayLabels";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";

type Props = {
  items: ServiceInvitationItem[];
  totalCount: number;
  page: number;
  loading: boolean;
  error: string;
  statusFilter: InvitationStatusFilter;
  queryInput: string;
  onStatusFilterChange: (value: InvitationStatusFilter) => void;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onRevoke: (invitation: ServiceInvitationItem) => void;
  onResend: (invitation: ServiceInvitationItem) => void;
};

/** 送信できなかった・届かなかった状態。管理者に再送か取り消しを選ばせる。 */
const DELIVERY_PROBLEM_STATUSES = new Set(["bounced", "complained", "suppressed", "failed"]);

function InvitationOrigin({ invitation }: { invitation: ServiceInvitationItem }) {
  const label = displayLabel(invitationOriginLabels, invitation.origin);
  return (
    <>
      {invitation.origin === "group" && invitation.groupName
        ? `${label}（${invitation.groupName}）`
        : label}
    </>
  );
}

function InvitationRow({
  invitation,
  onRevoke,
  onResend,
}: {
  invitation: ServiceInvitationItem;
  onRevoke: Props["onRevoke"];
  onResend: Props["onResend"];
}) {
  const emailStatus = invitation.emailStatus;
  return (
    <SystemAdminLedgerRow>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <SystemAdminLedgerRowHeading>
            <Box component="span" sx={{ wordBreak: "break-all" }}>
              {invitation.email}
            </Box>
          </SystemAdminLedgerRowHeading>
          <Chip
            color={invitation.status === "pending" ? "primary" : "default"}
            label={`招待: ${displayLabel(invitationStatusLabels, invitation.status)}`}
            size="small"
          />
          {emailStatus ? (
            <Chip
              color={DELIVERY_PROBLEM_STATUSES.has(emailStatus.status) ? "error" : "default"}
              label={`メール: ${displayLabel(emailJobStatusLabels, emailStatus.status)}`}
              size="small"
              variant="outlined"
            />
          ) : null}
        </Stack>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          招待元: <InvitationOrigin invitation={invitation} /> / 作成:{" "}
          {formatDateTimeForDisplay(invitation.createdAt)}
          {invitation.expiresAt
            ? ` / 有効期限: ${formatDateTimeForDisplay(invitation.expiresAt)}`
            : ""}
        </Typography>
        {emailStatus &&
        DELIVERY_PROBLEM_STATUSES.has(emailStatus.status) &&
        (invitation.canResend || invitation.canRevoke) ? (
          <Alert severity="warning" variant="outlined">
            招待メールを届けられていません。招待は取り消されていません。再送するか、取り消してください。
          </Alert>
        ) : null}
        {invitation.canResend || invitation.canRevoke ? (
          <Stack direction="row" spacing={1}>
            {invitation.canResend ? (
              <Button
                aria-label={`${invitation.email}へ招待メールを再送`}
                onClick={() => onResend(invitation)}
                size="small"
                variant="outlined"
              >
                再送
              </Button>
            ) : null}
            {invitation.canRevoke ? (
              <Button
                aria-label={`${invitation.email}への招待を取り消す`}
                color="error"
                onClick={() => onRevoke(invitation)}
                size="small"
                variant="outlined"
              >
                招待を取り消す
              </Button>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </SystemAdminLedgerRow>
  );
}

/** 招待の一覧。状態の絞り込み・メール検索・ページ送り・取り消し・再送。 */
export function SystemAdminInvitationList({
  items,
  totalCount,
  page,
  loading,
  error,
  statusFilter,
  queryInput,
  onStatusFilterChange,
  onQueryChange,
  onSearch,
  onPageChange,
  onRetry,
  onRevoke,
  onResend,
}: Props) {
  const from = totalCount === 0 ? 0 : page * INVITATION_PAGE_SIZE + 1;
  const to = page * INVITATION_PAGE_SIZE + items.length;
  const hasNext = to < totalCount;

  return (
    <SystemAdminSection title="招待の一覧">
      <Stack spacing={2}>
        <Stack
          component="form"
          direction={{ xs: "column", md: "row" }}
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
          spacing={2}
        >
          <TextField
            label="状態"
            onChange={(event) => onStatusFilterChange(event.target.value as InvitationStatusFilter)}
            select
            sx={{ minWidth: 200 }}
            value={statusFilter}
          >
            <MenuItem value="all">すべて（取消済みを除く）</MenuItem>
            {SERVICE_INVITATION_STATUSES.map((status) => (
              <MenuItem key={status} value={status}>
                {displayLabel(invitationStatusLabels, status)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            fullWidth
            label="メールアドレスで検索"
            onChange={(event) => onQueryChange(event.target.value)}
            value={queryInput}
          />
          <Button type="submit" variant="outlined">
            検索
          </Button>
        </Stack>
        {error ? (
          <Alert
            action={<Button onClick={onRetry}>再試行</Button>}
            severity="error"
            variant="outlined"
          >
            {error}
          </Alert>
        ) : null}
        {loading ? (
          <Stack aria-label="招待を読み込み中" spacing={1}>
            <Skeleton height={72} variant="rounded" />
            <Skeleton height={72} variant="rounded" />
          </Stack>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <SystemAdminEmptyState message="条件に合う招待はありません。" />
        ) : null}
        {!loading && items.length > 0 ? (
          <SystemAdminLedgerList label="招待の一覧">
            {items.map((invitation) => (
              <InvitationRow
                invitation={invitation}
                key={invitation.id}
                onResend={onResend}
                onRevoke={onRevoke}
              />
            ))}
          </SystemAdminLedgerList>
        ) : null}
        {totalCount > 0 ? (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Button disabled={loading || page === 0} onClick={() => onPageChange(page - 1)}>
              前へ
            </Button>
            <Typography aria-live="polite" sx={{ color: "text.secondary" }} variant="body2">
              {totalCount}件中 {from}〜{to}件
            </Typography>
            <Button disabled={loading || !hasNext} onClick={() => onPageChange(page + 1)}>
              次へ
            </Button>
          </Stack>
        ) : null}
      </Stack>
    </SystemAdminSection>
  );
}
