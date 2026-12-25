import { Alert, Box, Typography } from "@mui/material";
import type { UserDetail } from "../hooks/useSystemAdminUserDetail";
import { displayLabel, invitationStatusLabels } from "../lib/displayLabels";
import { DETAIL_LIST_LIMIT } from "../../../../lib/domain/systemAdmin/searchQuery";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";

type UserInvitationsSectionProps = {
  invitations: UserDetail["invitations"];
  invitationsTruncated?: boolean;
};

export function UserInvitationsSection({
  invitations,
  invitationsTruncated,
}: UserInvitationsSectionProps) {
  return (
    <SystemAdminSection title="招待状態">
      {invitations.length ? (
        <SystemAdminLedgerList label="招待状態の一覧">
          {invitations.map((invitation) => (
            <SystemAdminLedgerRow key={invitation.groupId}>
              <SystemAdminLedgerRowHeading>
                <Box component="span" sx={{ overflowWrap: "anywhere" }}>
                  {invitation.groupName}
                </Box>
              </SystemAdminLedgerRowHeading>
              <Typography
                sx={{ color: "text.secondary", overflowWrap: "anywhere" }}
                variant="body2"
              >
                groupId: {invitation.groupId} /{" "}
                {displayLabel(invitationStatusLabels, invitation.status)}
              </Typography>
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
