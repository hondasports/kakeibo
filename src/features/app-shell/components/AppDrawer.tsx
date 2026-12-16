import { Link, useLocation } from "react-router-dom";
import {
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { useTheme } from "@mui/material/styles";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import {
  DRAWER_WIDTH,
  DRAWER_WIDTH_MINI,
  type NavItem,
  isNavItemSelected,
} from "../lib/navigationConfig";

type AppDrawerProps = {
  navItems: NavItem[];
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
};

/** 開いたsidebarのbrand表示を返す。 */
function DrawerBrandLink() {
  return (
    <Box
      component={Link}
      to="/"
      sx={{
        display: "flex",
        alignItems: "center",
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
        sx={{
          height: 34,
          width: 34,
          flex: "0 0 auto",
        }}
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
          スズメモ
        </Typography>
      </Box>
    </Box>
  );
}

/** sidebar開閉状態に応じたheaderを表示する。 */
function DrawerToolbar({
  onToggleSidebar,
  sidebarOpen,
}: {
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
}) {
  return (
    <Toolbar
      sx={{
        justifyContent: sidebarOpen ? "space-between" : "center",
        minHeight: `calc(${designTokens.size.buttonMinHeight} + ${designTokens.space.md})`,
        px: sidebarOpen ? 1.5 : 0,
        gap: 1,
      }}
    >
      {sidebarOpen && <DrawerBrandLink />}
      <IconButton
        aria-label={sidebarOpen ? "サイドバーを閉じる" : "サイドバーを開く"}
        disableRipple
        onClick={onToggleSidebar}
        size="small"
        sx={{
          borderRadius: designTokens.radius.sm,
          color: "text.secondary",
          "&.Mui-focusVisible": {
            outline: `2px solid ${designTokens.color.primary.main}`,
            outlineOffset: 2,
          },
        }}
      >
        {sidebarOpen ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </IconButton>
    </Toolbar>
  );
}

/** 1件のnavigation項目を現在位置とsidebar状態に合わせて表示する。 */
function DrawerNavItem({
  item,
  pathname,
  shouldReduceMotion,
  sidebarOpen,
}: {
  item: NavItem;
  pathname: string;
  shouldReduceMotion: boolean;
  sidebarOpen: boolean;
}) {
  const selected = isNavItemSelected(pathname, item.path);
  const stateTransition = shouldReduceMotion
    ? "none"
    : `color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;

  const button = (
    <ListItemButton
      aria-current={selected ? "page" : undefined}
      selected={selected}
      disableRipple
      component={Link}
      to={item.path}
      sx={{
        justifyContent: sidebarOpen ? "flex-start" : "center",
        minHeight: designTokens.size.buttonMinHeightSp,
        px: sidebarOpen ? 1.5 : 0.5,
        position: "relative",
        borderRadius: designTokens.radius.sm,
        color: selected ? "primary.dark" : "text.secondary",
        transition: stateTransition,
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
      {selected ? (
        <Box
          aria-hidden
          className="app-nav-current-marker"
          component="span"
          sx={{
            position: "absolute",
            bottom: 3,
            left: sidebarOpen ? 46 : "50%",
            width: sidebarOpen ? 32 : 24,
            height: 3,
            transform: sidebarOpen ? "none" : "translateX(-50%)",
            borderRadius: designTokens.radius.pill,
            backgroundColor: "primary.main",
          }}
        />
      ) : null}
      <ListItemIcon
        sx={{
          minWidth: 0,
          mr: sidebarOpen ? 1.5 : 0,
          justifyContent: "center",
          color: selected ? "primary.dark" : "text.secondary",
          transition: stateTransition,
          "& .MuiSvgIcon-root": {
            fontSize: 22,
          },
        }}
      >
        {item.icon}
      </ListItemIcon>
      {sidebarOpen && <ListItemText primary={item.label} />}
    </ListItemButton>
  );

  return (
    <Tooltip
      title={item.label}
      placement="right"
      arrow
      disableHoverListener={sidebarOpen}
      disableFocusListener={sidebarOpen}
      disableTouchListener={sidebarOpen}
    >
      {button}
    </Tooltip>
  );
}

/** navigation項目一覧を表示する。 */
function DrawerNavList({
  navItems,
  pathname,
  shouldReduceMotion,
  sidebarOpen,
}: {
  navItems: NavItem[];
  pathname: string;
  shouldReduceMotion: boolean;
  sidebarOpen: boolean;
}) {
  return (
    <List
      disablePadding
      sx={{
        display: "grid",
        gap: 0.5,
        px: sidebarOpen ? 1 : 0.5,
        py: 1,
      }}
    >
      {navItems.map((item) => (
        <DrawerNavItem
          item={item}
          key={item.path}
          pathname={pathname}
          shouldReduceMotion={shouldReduceMotion}
          sidebarOpen={sidebarOpen}
        />
      ))}
    </List>
  );
}

export function AppDrawer({ navItems, onToggleSidebar, sidebarOpen }: AppDrawerProps) {
  const theme = useTheme();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const drawerWidth = sidebarOpen ? DRAWER_WIDTH : DRAWER_WIDTH_MINI;
  const widthTransition = shouldReduceMotion
    ? "none"
    : theme.transitions.create("width", {
        easing: "var(--motion-easing-standard)",
        duration: designTokens.motion.duration.medium,
      });

  return (
    <Drawer
      aria-label="サイドメニュー"
      elevation={0}
      role="navigation"
      variant="permanent"
      sx={{
        width: drawerWidth,
        flexShrink: 0,
        transition: widthTransition,
        "& .MuiDrawer-paper": {
          width: drawerWidth,
          boxSizing: "border-box",
          overflowX: "hidden",
          borderRight: `1px solid ${designTokens.color.border.subtle}`,
          boxShadow: "none",
          transition: widthTransition,
        },
      }}
    >
      <DrawerToolbar onToggleSidebar={onToggleSidebar} sidebarOpen={sidebarOpen} />
      <Divider />
      <DrawerNavList
        navItems={navItems}
        pathname={location.pathname}
        shouldReduceMotion={shouldReduceMotion}
        sidebarOpen={sidebarOpen}
      />
    </Drawer>
  );
}
