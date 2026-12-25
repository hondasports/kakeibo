import { Alert, Box, Button, Typography } from "@mui/material";
import type { GroupDetail, GroupDetailInvitation } from "../hooks/useSystemAdminGroupDetail";
import { formatDateTimeForDisplay } from "../../../utils/date";
import { displayLabel, invitationStatusLabels } from "../lib/displayLabels";
import { DETAIL_LIST_LIMIT } from "../../../../lib/domain/systemAdmin/searchQuery";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";

type GroupInvitationsSectionProps = {
  invitations: GroupDetail["invitations"];
  invitationsTruncated?: boolean;
  stale: boolean;
  onRequestRevoke: (invitation: GroupDetailInvitation) => void;
};

export function GroupInvitationsSection({
  invitations,
  invitationsTruncated,
  stale,
  onRequestRevoke,
}: GroupInvitationsSectionProps) {
  return (
    <SystemAdminSection title="招待状態">
      {invitations.length ? (
        <SystemAdminLedgerList label="グループ招待の一覧">
          {invitations.map((invitation) => (
            <SystemAdminLedgerRow key={invitation.id}>
              <SystemAdminLedgerRowHeading>
                <Box component="span" sx={{ overflowWrap: "anywhere" }}>
                  {invitation.email}
                </Box>
              </SystemAdminLedgerRowHeading>
              <Typography
                sx={{ color: "text.secondary", overflowWrap: "anywhere" }}
                variant="body2"
              >
                {displayLabel(invitationStatusLabels, invitation.status)} /{" "}
                {formatDateTimeForDisplay(invitation.createdAt)}
              </Typography>
              {invitation.status === "pending" ? (
                <Box sx={{ mt: 0.5 }}>
                  <Button
                    color="error"
                    disabled={stale}
                    onClick={() => onRequestRevoke(invitation)}
                    size="small"
                    variant="outlined"
                  >
                    保留中の招待を取り消す
                  </Button>
                </Box>
              ) : null}
            </SystemAdminLedgerRow>
          ))}
        </SystemAdminLedgerList>
      ) : (
        <SystemAdminEmptyState message="招待情報はありません。" />
      )}
      {invitationsTruncated ? (
        <Alert severity="warning" sx={{ mt: 1 }}>
          招待情報は上限{DETAIL_LIST_LIMIT}件まで表示しています（{invitations.length}件を表示）。
        </Alert>
      ) : null}
    </SystemAdminSection>
  );
}
