import { Button, Chip, Stack, Typography } from "@mui/material";
import { auditResultLabels, displayLabel } from "../lib/displayLabels";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
} from "../pages/SystemAdminPageFrame";
import type { SystemAdminAuditItem } from "../types";
import { formatDateTimeWithSecondsInJapanTime } from "../../../utils/date";

type AuditLogListProps = {
  logs: { page: unknown[]; isDone: boolean; continueCursor: string } | undefined;
  hasFilter: boolean;
  formatAction: (action: SystemAdminAuditItem["action"]) => string;
  onSelect: (item: SystemAdminAuditItem) => void;
  onLoadMore: (cursor: string) => void;
};

/** 監査ログ1件を台帳行で表示する。行本体のbuttonから詳細を開く。 */
function AuditLogRow({
  formatAction,
  item,
  onSelect,
}: {
  formatAction: AuditLogListProps["formatAction"];
  item: SystemAdminAuditItem;
  onSelect: (item: SystemAdminAuditItem) => void;
}) {
  const actionLabel = formatAction(item.action);
  return (
    <SystemAdminLedgerRow>
      <SystemAdminLedgerRowHeading>{actionLabel}</SystemAdminLedgerRowHeading>
      <Button
        aria-label={`${actionLabel}の詳細を見る`}
        fullWidth
        onClick={() => onSelect(item)}
        sx={{
          color: "inherit",
          display: "block",
          fontWeight: 400,
          letterSpacing: 0,
          mt: 0.5,
          p: 0,
          textAlign: "left",
          textTransform: "none",
        }}
        variant="text"
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ justifyContent: "space-between" }}
        >
          <Stack spacing={0.25} sx={{ minWidth: 0 }}>
            <Typography color="text.secondary" variant="body2">
              {formatDateTimeWithSecondsInJapanTime(item.createdAt)}
            </Typography>
            <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }} variant="body2">
              操作者: {item.actorDisplayName ?? item.actorUserId ?? item.actorType}
            </Typography>
            <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }} variant="body2">
              対象: {item.targetDisplayName ?? item.targetUserId ?? item.targetId ?? "-"}
            </Typography>
          </Stack>
          <Stack spacing={0.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
            <Chip
              color={item.result === "success" ? "success" : "error"}
              label={displayLabel(auditResultLabels, item.result)}
              size="small"
            />
            <Typography color="primary" variant="body2">
              詳細を見る
            </Typography>
          </Stack>
        </Stack>
      </Button>
    </SystemAdminLedgerRow>
  );
}

export function AuditLogList({
  logs,
  hasFilter,
  formatAction,
  onSelect,
  onLoadMore,
}: AuditLogListProps) {
  if (logs === undefined) {
    return (
      <Typography aria-live="polite" role="status">
        監査ログを読み込んでいます…
      </Typography>
    );
  }

  if (logs.page.length === 0) {
    return (
      <SystemAdminEmptyState
        message={hasFilter ? "条件に一致する監査ログはありません。" : "監査ログはまだありません。"}
      />
    );
  }

  return (
    <>
      <SystemAdminLedgerList label="監査ログ一覧">
        {logs.page.map((raw) => {
          const item = raw as SystemAdminAuditItem;
          return (
            <AuditLogRow
              formatAction={formatAction}
              item={item}
              key={item.id}
              onSelect={onSelect}
            />
          );
        })}
      </SystemAdminLedgerList>
      {logs.isDone ? (
        <Typography color="text.secondary" sx={{ mt: 1 }} variant="body2">
          最後のページです
        </Typography>
      ) : (
        <Button onClick={() => onLoadMore(logs.continueCursor)} sx={{ mt: 1 }}>
          次のページ
        </Button>
      )}
    </>
  );
}
