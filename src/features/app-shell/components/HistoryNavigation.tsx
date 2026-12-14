import { Box, Button, Stack, Typography } from "@mui/material";
import { Link, useLocation } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";

type HistoryNavigationProps = {
  weeklyPath: string;
  monthlyPath: string;
  searchPath: string;
};

type HistoryNavigationItem = {
  label: string;
  path: string;
  active: boolean;
};

function isWeeklyHistoryPath(pathname: string) {
  return pathname.startsWith("/weeks/") && pathname !== "/weeks/current/input";
}

function isMonthlyHistoryPath(pathname: string) {
  return pathname.startsWith("/months/");
}

function isSearchHistoryPath(pathname: string) {
  return pathname === "/search";
}

export function HistoryNavigation({ weeklyPath, monthlyPath, searchPath }: HistoryNavigationProps) {
  const { pathname } = useLocation();
  const shouldReduceMotion = useReducedMotion() ?? false;
  const stateTransition = shouldReduceMotion
    ? "none"
    : `color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;
  const items: HistoryNavigationItem[] = [
    { label: "週次サマリー", path: weeklyPath, active: isWeeklyHistoryPath(pathname) },
    { label: "月次サマリー", path: monthlyPath, active: isMonthlyHistoryPath(pathname) },
    { label: "履歴検索", path: searchPath, active: isSearchHistoryPath(pathname) },
  ];

  return (
    <Box
      aria-label="履歴メニュー"
      component="nav"
      sx={{
        borderBottom: "1px solid",
        borderColor: "divider",
        py: { xs: 0.5, sm: 1 },
      }}
    >
      <Stack spacing={{ xs: 0, sm: 1 }}>
        <Typography
          component="h2"
          variant="subtitle1"
          sx={{ display: { xs: "none", sm: "block" }, fontWeight: 800 }}
        >
          履歴
        </Typography>
        <Box
          sx={{
            display: { xs: "grid", sm: "flex" },
            gap: { xs: 0.5, sm: 1 },
            gridTemplateColumns: { xs: "repeat(3, minmax(0, 1fr))", sm: "none" },
            width: "100%",
          }}
        >
          {items.map((item) => (
            <Button
              key={item.label}
              aria-current={item.active ? "page" : undefined}
              component={Link}
              disableRipple
              nativeButton={false}
              sx={{
                position: "relative",
                flex: { sm: "0 1 auto" },
                minHeight: designTokens.size.buttonMinHeightSp,
                minWidth: { xs: 0 },
                px: { xs: 0.5, sm: 2 },
                borderRadius: designTokens.radius.sm,
                color: item.active ? "primary.dark" : "text.secondary",
                fontSize: designTokens.typography.body2.fontSize,
                fontWeight: item.active ? 800 : 500,
                lineHeight: 1.25,
                whiteSpace: "nowrap",
                transition: stateTransition,
                "&:hover": {
                  backgroundColor: "var(--color-surface-sunken)",
                },
                "&.Mui-focusVisible": {
                  backgroundColor: "var(--color-surface-sunken)",
                  outline: `2px solid ${designTokens.color.primary.main}`,
                  outlineOffset: 2,
                },
              }}
              to={item.path}
              variant="text"
            >
              {item.active ? (
                <Box
                  aria-hidden
                  className="app-history-nav-current-indicator"
                  component="span"
                  sx={{
                    position: "absolute",
                    bottom: 3,
                    left: "18%",
                    right: "18%",
                    height: 3,
                    borderRadius: designTokens.radius.pill,
                    backgroundColor: "primary.main",
                  }}
                />
              ) : null}
              {item.label}
            </Button>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
