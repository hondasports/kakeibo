import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { useQuery } from "convex/react";
import { Box, Typography, useMediaQuery } from "@mui/material";
import { AnimatePresence } from "framer-motion";
import { useTheme } from "@mui/material/styles";
import { PageTransition } from "../../ui";
import { AppBottomNav } from "./AppBottomNav";
import { AppDrawer } from "./AppDrawer";
import { NavigationPendingOutlet } from "./NavigationPendingOutlet";
import { UserMenu } from "./UserMenu";
import { createNavItems, isNavItemSelected } from "../lib/navigationConfig";
import { ExpenseSearchBox } from "../../expense-search";
import { ActiveGroupLink } from "../../group-admin";
import { designTokens } from "../../../designTokens";
export function AppLayout() {
  const theme = useTheme();
  const isPC = useMediaQuery(theme.breakpoints.up("md"));
  const location = useLocation();
  const outlet = useOutlet();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const userProfile = useQuery(api.users.queries.getUserProfile);
  const navItems = createNavItems(userProfile?.weeklyStartDay);
  const currentNavItem = navItems.find((item) => isNavItemSelected(location.pathname, item.path));
  const headerTitle = currentNavItem?.label ?? "Suzumemo";
  const showHeaderBrand = !isPC || !sidebarOpen;

  return (
    <Box className="app-layout">
      {isPC ? (
        <AppDrawer
          navItems={navItems}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          sidebarOpen={sidebarOpen}
        />
      ) : null}

      <Box
        className="app-layout-main"
        sx={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}
      >
        <Box
          component="header"
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: { xs: 1, sm: 1.5 },
            px: { xs: 1.25, sm: 2 },
            py: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
            backgroundColor: "var(--color-surface-panel)",
          }}
        >
          {showHeaderBrand ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flexShrink: 0 }}>
              <Box
                alt=""
                component="img"
                src="/suzumemo-app-icon.svg"
                sx={{
                  height: 26,
                  width: 26,
                  flex: "0 0 auto",
                }}
              />
              <Typography
                className="app-header-title"
                component="span"
                noWrap
                sx={{
                  fontSize: designTokens.typography.h6.fontSize,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
                variant="subtitle1"
              >
                {headerTitle}
              </Typography>
            </Box>
          ) : (
            <Box />
          )}
          <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1, sm: 1.5 }, minWidth: 0 }}>
            {isPC ? <ActiveGroupLink /> : null}
            <ExpenseSearchBox />
            <UserMenu />
          </Box>
        </Box>

        <Box component="main" sx={{ flex: 1 }}>
          <AnimatePresence mode="wait">
            <PageTransition key={location.pathname}>
              <NavigationPendingOutlet outlet={outlet} />
            </PageTransition>
          </AnimatePresence>
        </Box>
      </Box>

      {!isPC ? <AppBottomNav navItems={navItems} /> : null}
    </Box>
  );
}
