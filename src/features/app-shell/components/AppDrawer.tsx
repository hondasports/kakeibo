import { useLocation } from "react-router-dom";
import { Divider, Drawer, IconButton, List, Toolbar } from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { useTheme } from "@mui/material/styles";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import {
  NavigationBrandLink,
  NavigationListItemButton,
  motionTransitions,
  resolveMotionTransition,
} from "../../ui";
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
      {sidebarOpen && <NavigationBrandLink subtitle="スズメモ" to="/" />}
      <IconButton
        aria-label={sidebarOpen ? "サイドバーを閉じる" : "サイドバーを開く"}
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
        <NavigationListItemButton
          collapsed={!sidebarOpen}
          item={item}
          key={item.path}
          selected={isNavItemSelected(pathname, item.path)}
          showCurrentMarker
          tooltip={{ disabled: sidebarOpen, title: item.label }}
          transition={resolveMotionTransition(
            motionTransitions.colorAndBackground,
            shouldReduceMotion,
          )}
          variant="sidebar"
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
  const widthTransition = resolveMotionTransition(
    theme.transitions.create("width", {
      easing: "var(--motion-easing-standard)",
      duration: designTokens.motion.duration.medium,
    }),
    shouldReduceMotion,
  );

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
