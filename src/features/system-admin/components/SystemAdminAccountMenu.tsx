import { useState } from "react";
import { useUser } from "@clerk/react";
import { Alert, Avatar, Box, Button, Menu, MenuItem, Typography } from "@mui/material";
import { getClerkUserFriendlyDisplayName, useSignOutWithState } from "../../auth";

export function SystemAdminAccountMenu() {
  const { user } = useUser();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const { executeSignOut, isSigningOut, signOutError, clearSignOutError } = useSignOutWithState();
  const open = Boolean(anchorEl);
  const displayName = getClerkUserFriendlyDisplayName(user) ?? "ログイン中";
  const accountLabel = isSigningOut ? "ログアウト中" : displayName;
  const emailAddress = user?.primaryEmailAddress?.emailAddress ?? "メールアドレスを確認できません";

  const handleClose = () => setAnchorEl(null);

  const handleSignOut = async () => {
    handleClose();
    await executeSignOut();
  };

  return (
    <>
      {signOutError ? (
        <Alert
          onClose={clearSignOutError}
          severity="error"
          sx={{ width: { xs: "100%", sm: 360 } }}
          variant="outlined"
        >
          {signOutError}
        </Alert>
      ) : null}
      <Button
        aria-label={`${accountLabel}（ログイン中のアカウント）のメニューを開く`}
        aria-controls={open ? "system-admin-account-menu" : undefined}
        aria-expanded={open ? "true" : undefined}
        aria-haspopup="menu"
        color="secondary"
        disabled={isSigningOut}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{
          gap: "var(--space-xs)",
          maxWidth: { xs: "100%", sm: 360 },
          minWidth: 0,
          px: { xs: 1, sm: 2 },
        }}
        variant="outlined"
      >
        <Avatar alt={displayName} src={user?.imageUrl} sx={{ height: 24, width: 24 }}>
          {displayName.slice(0, 1)}
        </Avatar>
        <Box
          component="span"
          sx={{
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {accountLabel}
        </Box>
      </Button>
      <Menu
        anchorEl={anchorEl}
        id="system-admin-account-menu"
        onClose={handleClose}
        open={open}
        slotProps={{ list: { disabledItemsFocusable: true } }}
      >
        <MenuItem
          disabled
          sx={{
            alignItems: "flex-start",
            whiteSpace: "normal",
            "&.Mui-disabled": { opacity: 1 },
            "&:focus-visible": {
              outline: "2px solid",
              outlineColor: "primary.main",
              outlineOffset: "-2px",
            },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography color="text.secondary" variant="caption">
              ログイン中のアカウント
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere" }} variant="body2">
              {emailAddress}
            </Typography>
          </Box>
        </MenuItem>
        <MenuItem disabled={isSigningOut} onClick={handleSignOut}>
          ログアウト
        </MenuItem>
      </Menu>
    </>
  );
}
