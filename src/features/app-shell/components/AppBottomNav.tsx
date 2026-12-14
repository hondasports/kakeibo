import { Link, useLocation } from "react-router-dom";
import { BottomNavigation, BottomNavigationAction, Box, Paper } from "@mui/material";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import { getBottomNavValue, isNavItemSelected, type NavItem } from "../lib/navigationConfig";

type AppBottomNavProps = {
  navItems: NavItem[];
};

export function AppBottomNav({ navItems }: AppBottomNavProps) {
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const actionTransition = shouldReduceMotion
    ? "none"
    : `color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;
  const labelTransition = shouldReduceMotion
    ? "none"
    : `font-size ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;

  return (
    <Paper
      aria-label="ボトムナビゲーション"
      component="nav"
      sx={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 1200,
        borderRadius: 0,
        boxShadow: "none",
        pb: "env(safe-area-inset-bottom)",
        transition: "none",
      }}
      elevation={0}
    >
      <BottomNavigation
        showLabels
        value={getBottomNavValue(location.pathname, navItems)}
        sx={{
          height: "var(--size-bottom-nav-height)",
          borderTop: "1px solid",
          borderColor: "divider",
          backgroundColor: "transparent",
          "& .MuiBottomNavigationAction-root": {
            position: "relative",
            height: "100%",
            minWidth: 0,
            maxWidth: "none",
            minHeight: designTokens.size.buttonMinHeightSp,
            mx: 0,
            my: 0,
            px: 0.5,
            pt: 0.5,
            pb: 1,
            borderRadius: 0,
            color: "text.secondary",
            opacity: 1,
            transition: actionTransition,
            "&:hover": {
              backgroundColor: "var(--color-surface-sunken)",
            },
            "&.Mui-selected": {
              backgroundColor: "transparent",
              color: "primary.dark",
              "&:hover": {
                backgroundColor: "var(--color-surface-sunken)",
              },
              "& .MuiBottomNavigationAction-label": {
                fontSize: designTokens.typography.body2.fontSize,
                fontWeight: 800,
              },
            },
            "&.Mui-focusVisible": {
              backgroundColor: "var(--color-surface-sunken)",
              outline: `2px solid ${designTokens.color.primary.main}`,
              outlineOffset: -2,
              zIndex: 1,
            },
            "& .MuiBottomNavigationAction-label": {
              fontSize: designTokens.typography.caption.fontSize,
              fontWeight: 500,
              lineHeight: 1.2,
              opacity: 1,
              transition: labelTransition,
            },
            "& .MuiSvgIcon-root": {
              fontSize: 22,
            },
          },
        }}
      >
        {navItems.map((item) => {
          const selected = isNavItemSelected(location.pathname, item.path);
          return (
            <BottomNavigationAction
              key={item.path}
              aria-current={selected ? "page" : undefined}
              disableRipple
              label={item.label}
              icon={
                <>
                  {item.icon}
                  {selected ? (
                    <Box
                      aria-hidden
                      className="app-bottom-nav-current-indicator"
                      component="span"
                      sx={{
                        position: "absolute",
                        bottom: 3,
                        left: "20%",
                        right: "20%",
                        height: 3,
                        borderRadius: designTokens.radius.pill,
                        backgroundColor: "primary.main",
                      }}
                    />
                  ) : null}
                </>
              }
              component={Link}
              to={item.path}
            />
          );
        })}
      </BottomNavigation>
    </Paper>
  );
}
