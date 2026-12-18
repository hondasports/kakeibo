import { Box } from "@mui/material";

export function SuzumemoLogoLockup({
  centered = false,
  width = "min(180px, 60vw)",
}: {
  centered?: boolean;
  width?: string;
}) {
  return (
    <Box
      alt="Suzumemo スズメモ"
      component="img"
      src="/suzumemo-logo-lockup.svg"
      sx={{
        display: "block",
        height: "auto",
        ...(centered ? { mx: "auto" } : {}),
        width,
      }}
    />
  );
}
