import { Box } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { recordPrimaryLineMinHeight, recordSecondaryLineMinHeight } from "../recordLineLayout";

function QuietLoadingLine({ secondary = false, width }: { secondary?: boolean; width: string }) {
  return (
    <Box
      aria-hidden
      className="quiet-loading-line"
      component="span"
      sx={{
        alignItems: "center",
        display: secondary ? { xs: "none", md: "flex" } : "flex",
        minHeight: secondary ? recordSecondaryLineMinHeight : recordPrimaryLineMinHeight,
        typography: secondary ? "caption" : { xs: "caption", md: "body2" },
        width: "100%",
      }}
    >
      <Box
        component="span"
        sx={{
          bgcolor: designTokens.color.surface.sunken,
          borderRadius: 999,
          display: "block",
          height: "0.45em",
          mx: "auto",
          width,
        }}
      />
    </Box>
  );
}

export function QuietLoadingLines({ showTotalLine = false }: { showTotalLine?: boolean }) {
  return (
    <>
      <QuietLoadingLine width="62%" />
      {showTotalLine ? <QuietLoadingLine secondary width="48%" /> : null}
    </>
  );
}
