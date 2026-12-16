import type { ElementType, ReactNode } from "react";
import { Box, Paper } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

export type SummarySurface = "panel" | "flat";

const flatSurfaceSx = {
  background: "transparent",
  borderRadius: 0,
  borderTop: "1px solid var(--color-border-subtle)",
  boxShadow: "none",
} as const;

const flatSurfaceContentSx = {
  padding: "var(--space-md) 0 0",
} as const;

/** panelでは従来のPaper構造、flatでは枠なしの面を共有する。 */
export function SummarySurfaceFrame({
  children,
  className,
  contentClassName,
  contentSx,
  flatComponent,
  surface = "panel",
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  contentSx: SxProps<Theme>;
  flatComponent?: ElementType;
  surface?: SummarySurface;
}) {
  const content = (
    <Box className={contentClassName} sx={surface === "flat" ? flatSurfaceContentSx : contentSx}>
      {children}
    </Box>
  );

  if (surface === "flat") {
    return (
      <Box className={className} component={flatComponent ?? "div"} sx={flatSurfaceSx}>
        {content}
      </Box>
    );
  }

  return (
    <Paper className={`paper-panel${className ? ` ${className}` : ""}`} elevation={0}>
      {content}
    </Paper>
  );
}
