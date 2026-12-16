import { useState } from "react";
import { Link } from "react-router-dom";
import { useClerk, useUser } from "@clerk/react";
import { Alert, Avatar, Button, Menu, MenuItem } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import { getClerkUserFriendlyDisplayName, useSignOutWithState } from "../../auth";

const menuItemSx: SxProps<Theme> = {
  minHeight: designTokens.size.buttonMinHeightSp,
  borderRadius: designTokens.radius.sm,
  color: "text.primary",
  fontSize: designTokens.typography.body2.fontSize,
  "&.Mui-focusVisible": {
    backgroundColor: "var(--color-surface-sunken)",
    outline: `2px solid ${designTokens.color.primary.main}`,
    outlineOffset: -2,
  },
};

export function UserMenu() {
  const { openUserProfile } = useClerk();
  const { user } = useUser();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const { executeSignOut, isSigningOut, signOutError, clearSignOutError } = useSignOutWithState();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const open = Boolean(anchorEl);
  const displayName = getClerkUserFriendlyDisplayName(user) ?? "ログイン中";

  const handleClose = () => setAnchorEl(null);

  const handleOpenProfile = () => {
    handleClose();
    openUserProfile();
  };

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
        aria-label="ユーザーメニューを開く"
        aria-controls={open ? "user-menu" : undefined}
        aria-expanded={open ? "true" : undefined}
        aria-haspopup="menu"
        className="user-menu-button"
        disabled={isSigningOut}
        disableRipple
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{
          flexShrink: 0,
          gap: 0.75,
          minWidth: designTokens.size.buttonMinHeightSp,
          px: { xs: 0.5, sm: 1 },
          borderRadius: designTokens.radius.sm,
          color: "text.secondary",
          fontSize: designTokens.typography.body2.fontSize,
          fontWeight: 700,
          "&:hover": {
            backgroundColor: "var(--color-surface-sunken)",
          },
          "&.Mui-focusVisible": {
            backgroundColor: "var(--color-surface-sunken)",
            outline: `2px solid ${designTokens.color.primary.main}`,
            outlineOffset: 2,
          },
        }}
        variant="text"
      >
        <Avatar
          alt={displayName}
          src={user?.imageUrl}
          sx={{
            height: 24,
            width: 24,
            bgcolor: "var(--color-surface-sunken)",
            color: "primary.dark",
            fontSize: designTokens.typography.caption.fontSize,
            fontWeight: 800,
          }}
        >
          {displayName.slice(0, 1)}
        </Avatar>
        <span>{isSigningOut ? "ログアウト中" : displayName}</span>
      </Button>
      <Menu
        anchorEl={anchorEl}
        id="user-menu"
        onClose={handleClose}
        open={open}
        slotProps={{
          paper: {
            elevation: 0,
            sx: {
              border: "1px solid",
              borderColor: "divider",
              borderRadius: designTokens.radius.md,
              boxShadow: "none",
              backgroundImage: "none",
            },
          },
        }}
        transitionDuration={shouldReduceMotion ? 0 : designTokens.motion.duration.short}
      >
        <MenuItem
          component={Link}
          disableRipple
          onClick={handleClose}
          sx={menuItemSx}
          to="/updates"
        >
          更新履歴
        </MenuItem>
        <MenuItem disableRipple disabled={isSigningOut} onClick={handleOpenProfile} sx={menuItemSx}>
          アカウント設定
        </MenuItem>
        <MenuItem disableRipple disabled={isSigningOut} onClick={handleSignOut} sx={menuItemSx}>
          ログアウト
        </MenuItem>
      </Menu>
    </>
  );
}
