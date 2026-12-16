import { useId } from "react";
import { Box, Button, Typography } from "@mui/material";
import type { UserDetail } from "../hooks/useSystemAdminUserDetail";

type UserProfileCardProps = {
  detail: UserDetail;
  onClearActive: () => void;
};

/** ユーザーの基本情報を、名前を見出しとする平らなセクションで表示する。 */
export function UserProfileCard({ detail, onClearActive }: UserProfileCardProps) {
  const headingId = useId();
  return (
    <Box component="section" aria-labelledby={headingId}>
      <Typography component="h3" id={headingId} variant="h5">
        {detail.displayName}
      </Typography>
      <Box sx={{ mt: 1 }}>
        <Typography>email: {detail.email ?? "未登録"}</Typography>
        <Typography sx={{ overflowWrap: "anywhere" }}>userId: {detail.userId}</Typography>
        <Typography data-testid="system-admin-active-group" sx={{ overflowWrap: "anywhere" }}>
          activeGroupId: {detail.activeGroupId ?? "未選択"}
        </Typography>
        <Box sx={{ mt: 1 }}>
          <Button disabled={!detail.activeGroupId} onClick={onClearActive} variant="outlined">
            activeグループを解除
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
