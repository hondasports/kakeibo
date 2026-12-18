import { Link } from "react-router-dom";
import { Box, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";

export function NavigationBrandLink({
  minHeight,
  subtitle,
  to,
}: {
  minHeight?: string;
  subtitle: string;
  to: string;
}) {
  return (
    <Box
      component={Link}
      to={to}
      sx={{
        display: "flex",
        alignItems: "center",
        ...(minHeight ? { minHeight } : {}),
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
          {subtitle}
        </Typography>
      </Box>
    </Box>
  );
}
