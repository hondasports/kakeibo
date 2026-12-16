import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  Alert,
  AppBar,
  Box,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
  useMediaQuery,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import DashboardIcon from "@mui/icons-material/Dashboard";
import GroupIcon from "@mui/icons-material/Group";
import ManageAccountsIcon from "@mui/icons-material/ManageAccounts";
import HistoryIcon from "@mui/icons-material/History";
import DeleteSweepIcon from "@mui/icons-material/DeleteSweep";
import NotificationsIcon from "@mui/icons-material/Notifications";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import { useTheme } from "@mui/material/styles";

import type { AppEnvironment } from "../../../../lib/domain/systemAdmin/environment";
import { designTokens } from "../../../designTokens";
import { QuietInteractionThemeProvider } from "../../ui";
import { SystemAdminAccountMenu } from "./SystemAdminAccountMenu";

const DRAWER_WIDTH = 248;
const navItems = [
  { label: "管理トップ", path: "/admin", icon: <DashboardIcon /> },
  { label: "ユーザー", path: "/admin/users", icon: <ManageAccountsIcon /> },
  { label: "グループ", path: "/admin/groups", icon: <GroupIcon /> },
  { label: "監査ログ", path: "/admin/audit-logs", icon: <HistoryIcon /> },
  { label: "管理者", path: "/admin/system-admins", icon: <AdminPanelSettingsIcon /> },
  { label: "招待", path: "/admin/invitations", icon: <EmailOutlinedIcon /> },
  { label: "削除ジョブ", path: "/admin/group-deletion", icon: <DeleteSweepIcon /> },
  { label: "通知設定", path: "/admin/notifications", icon: <NotificationsIcon /> },
];

const environmentLabel: Record<AppEnvironment, string> = {
  development: "Development",
  preview: "Preview",
  production: "Production",
};

/** 家計の枠と同じSuzumemoブランドを管理画面のdrawerへ示す。 */
function AdminBrandLink() {
  return (
    <Box
      component={Link}
      to="/"
      sx={{
        display: "flex",
        alignItems: "center",
        minHeight: designTokens.size.buttonMinHeightSp,
        minWidth: 0,
        gap: 1,
        borderRadius: designTokens.radius.sm,
        textDecoration: "none",
        color: "inherit",
        "&:focus-visible": {
          outline: `2px solid ${designTokens.color.primary.main}`,
          outlineOffset: 2,
        },
      }}
    >
      <Box
        alt=""
        component="img"
        src="/suzumemo-app-icon.svg"
        sx={{ height: 34, width: 34, flex: "0 0 auto" }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          variant="h6"
          sx={{ display: "block", fontWeight: 800, lineHeight: 1.05 }}
        >
          Suzumemo
        </Typography>
        <Typography
          component="span"
          color="text.secondary"
          sx={{
            display: "block",
            fontSize: designTokens.typography.caption.fontSize,
            fontWeight: 700,
            lineHeight: 1.1,
          }}
        >
          管理コンソール
        </Typography>
      </Box>
    </Box>
  );
}

/** 1件の管理メニュー項目を現在位置に合わせて示す。 */
function AdminNavItem({
  item,
  pathname,
  onNavigate,
}: {
  item: (typeof navItems)[number];
  pathname: string;
  onNavigate: () => void;
}) {
  const selected = item.path === "/admin" ? pathname === item.path : pathname.startsWith(item.path);
  return (
    <ListItemButton
      aria-current={selected ? "page" : undefined}
      component={Link}
      key={item.path}
      onClick={onNavigate}
      selected={selected}
      to={item.path}
      sx={{
        minHeight: designTokens.size.buttonMinHeightSp,
        borderRadius: designTokens.radius.sm,
        color: selected ? "primary.dark" : "text.secondary",
        "&:hover": {
          backgroundColor: "var(--color-surface-sunken)",
        },
        "&.Mui-selected": {
          backgroundColor: "transparent",
          color: "primary.dark",
          "&:hover": {
            backgroundColor: "var(--color-surface-sunken)",
          },
          "& .MuiListItemIcon-root": {
            color: "primary.dark",
          },
        },
        "&.Mui-focusVisible": {
          backgroundColor: "var(--color-surface-sunken)",
          outline: `2px solid ${designTokens.color.primary.main}`,
          outlineOffset: 2,
        },
        "& .MuiListItemText-primary": {
          fontSize: selected
            ? designTokens.typography.h6.fontSize
            : designTokens.typography.body2.fontSize,
          fontWeight: selected ? 800 : 500,
          lineHeight: 1.35,
        },
      }}
    >
      <ListItemIcon
        sx={{
          minWidth: 0,
          mr: 1.5,
          justifyContent: "center",
          color: selected ? "primary.dark" : "text.secondary",
          "& .MuiSvgIcon-root": { fontSize: 22 },
        }}
      >
        {item.icon}
      </ListItemIcon>
      <ListItemText primary={item.label} />
    </ListItemButton>
  );
}

export function SystemAdminLayout({ environment }: { environment: AppEnvironment }) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const drawer = (
    <Box component="nav" aria-label="システム管理者メニュー" sx={{ width: DRAWER_WIDTH }}>
      <Toolbar
        sx={{ minHeight: `calc(${designTokens.size.buttonMinHeight} + ${designTokens.space.md})` }}
      >
        <AdminBrandLink />
      </Toolbar>
      <List disablePadding sx={{ display: "grid", gap: 0.5, px: 1, py: 1 }}>
        {navItems.map((item) => (
          <AdminNavItem
            item={item}
            key={item.path}
            pathname={location.pathname}
            onNavigate={() => setMobileOpen(false)}
          />
        ))}
      </List>
    </Box>
  );

  return (
    <QuietInteractionThemeProvider>
      <Box sx={{ bgcolor: "background.default", display: "flex", minHeight: "100vh" }}>
        {isDesktop ? (
          <Drawer
            elevation={0}
            open
            variant="permanent"
            sx={{
              "& .MuiDrawer-paper": {
                borderRight: `1px solid ${designTokens.color.border.subtle}`,
                boxShadow: "none",
              },
            }}
          >
            {drawer}
          </Drawer>
        ) : null}
        {!isDesktop ? (
          <Drawer
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            sx={{
              "& .MuiDrawer-paper": {
                borderRight: `1px solid ${designTokens.color.border.subtle}`,
                boxShadow: "none",
              },
            }}
          >
            {drawer}
          </Drawer>
        ) : null}
        <Box
          component="main"
          sx={{ flex: 1, minWidth: 0, ml: isDesktop ? `${DRAWER_WIDTH}px` : 0 }}
        >
          <AppBar
            color="inherit"
            elevation={0}
            position="static"
            sx={{ borderBottom: 1, borderColor: "divider" }}
          >
            <Toolbar sx={{ gap: 1, flexWrap: "wrap" }}>
              {!isDesktop ? (
                <IconButton
                  aria-label="管理メニューを開く"
                  edge="start"
                  onClick={() => setMobileOpen(true)}
                >
                  <MenuIcon />
                </IconButton>
              ) : null}
              <Typography component="h1" sx={{ flexGrow: 1, fontWeight: 700, minWidth: 0 }}>
                システム管理者として操作
              </Typography>
              <Chip
                color={environment === "production" ? "error" : "info"}
                label={`環境: ${environmentLabel[environment]}`}
                size="small"
              />
              <SystemAdminAccountMenu />
            </Toolbar>
          </AppBar>
          <Box sx={{ px: { xs: 2, md: 4 }, py: 2 }}>
            <AlertBanner />
            <Box sx={{ mt: 3 }}>
              <Outlet />
            </Box>
          </Box>
        </Box>
      </Box>
    </QuietInteractionThemeProvider>
  );
}

function AlertBanner() {
  return (
    <Alert aria-label="家計データ非表示の注意" severity="info" variant="outlined">
      家計データは表示されません。ユーザー・グループの管理情報だけを扱います。
    </Alert>
  );
}
