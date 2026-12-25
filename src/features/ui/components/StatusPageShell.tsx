import type { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { SuzumemoLogoLockup } from "./SuzumemoLogoLockup";

export type StatusPageComponent = "main" | "div";
export type StatusPageLabelTone = "neutral" | "error";
export type StatusPageActionColor = "primary" | "error";

export function StatusPageShell({
  bottomContent,
  brandVisual,
  children,
  className,
  component = "main",
  description,
  footer,
  label,
  labelTone = "neutral",
  live = false,
  role,
  title,
}: {
  bottomContent?: ReactNode;
  brandVisual?: ReactNode;
  children?: ReactNode;
  className?: string;
  component?: StatusPageComponent;
  description: string;
  footer?: ReactNode;
  label: string;
  labelTone?: StatusPageLabelTone;
  live?: boolean;
  role?: string;
  title: string;
}) {
  const outerClassName = className ? `auth-screen ${className}` : "auth-screen";

  return (
    <Box className={outerClassName} component={component}>
      <Stack
        spacing={{ xs: 3, sm: 4 }}
        sx={{
          alignItems: "center",
          textAlign: "center",
          width: "min(100%, 560px)",
        }}
      >
        {brandVisual ?? <SuzumemoLogoLockup />}

        <Stack
          role={role}
          spacing={2.5}
          sx={{ alignItems: "center", width: "100%" }}
          {...(live ? { "aria-atomic": true, "aria-live": "polite" } : {})}
        >
          <Stack spacing={1.25} sx={{ width: "100%" }}>
            <Typography
              component="p"
              sx={{
                color:
                  labelTone === "error"
                    ? designTokens.color.error.main
                    : designTokens.color.text.secondary,
                fontWeight: 700,
              }}
              variant="caption"
            >
              {label}
            </Typography>
            <Typography component="h1" variant="h4">
              {title}
            </Typography>
            <Typography sx={{ color: "text.secondary" }} variant="body1">
              {description}
            </Typography>
          </Stack>

          {children}
          {bottomContent}
        </Stack>

        {footer}
      </Stack>
    </Box>
  );
}
