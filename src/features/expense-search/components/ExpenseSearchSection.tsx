import { useId, type ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";

type ExpenseSearchSectionProps = {
  children: ReactNode;
  className?: string;
  dataTestId?: string;
  description?: ReactNode;
  title: ReactNode;
};

export function ExpenseSearchSection({
  children,
  className,
  dataTestId,
  description,
  title,
}: ExpenseSearchSectionProps) {
  const titleId = useId();
  return (
    <Box
      aria-labelledby={titleId}
      className={["expense-search-section", className].filter(Boolean).join(" ")}
      component="section"
      data-testid={dataTestId}
      sx={{
        borderTop: "1px solid",
        borderColor: "divider",
        minWidth: 0,
        pt: { xs: 2, md: 2.5 },
      }}
    >
      <Stack spacing={{ xs: 1.5, md: 2 }}>
        <Box>
          <Typography component="h2" id={titleId} variant="h6">
            {title}
          </Typography>
          {description !== undefined ? (
            <Typography
              color="text.secondary"
              sx={{ fontVariantNumeric: "tabular-nums", mt: 0.5 }}
              variant="body2"
            >
              {description}
            </Typography>
          ) : null}
        </Box>
        {children}
      </Stack>
    </Box>
  );
}
