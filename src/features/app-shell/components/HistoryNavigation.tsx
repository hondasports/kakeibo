import { Box, Button, Stack, Typography } from "@mui/material";
import { Link, useLocation } from "react-router-dom";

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
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        p: { xs: 0.5, sm: 1.5 },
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
              nativeButton={false}
              sx={{
                flex: { sm: "0 1 auto" },
                minHeight: 44,
                minWidth: { xs: 0 },
                px: { xs: 0.5, sm: 2 },
                whiteSpace: "nowrap",
              }}
              to={item.path}
              variant={item.active ? "contained" : "outlined"}
            >
              {item.label}
            </Button>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}
