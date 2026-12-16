import type { ProductUpdate } from "../../../../lib/domain/productUpdates";
import { Box, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import generatedUpdates from "../../../generated/product-updates.json?raw";
import { ProductUpdateList } from "../components/ProductUpdateList";
import { SiteCreditsFooter } from "../components/SiteCreditsFooter";

const productUpdates = JSON.parse(generatedUpdates) as ProductUpdate[];

export function UpdatesPage() {
  const appVersion = import.meta.env.VITE_APP_VERSION ?? "local";

  return (
    <Box
      className="auth-screen"
      component="main"
      sx={{ alignContent: "start", py: { xs: 3, sm: 4 } }}
    >
      <Box className="app-main" sx={{ maxWidth: 720 }}>
        <Stack spacing={{ xs: 3, sm: 4 }}>
          <Box
            alt="Suzumemo スズメモ"
            component="img"
            src="/suzumemo-logo-lockup.svg"
            sx={{ display: "block", height: "auto", width: "min(180px, 60vw)" }}
          />
          <Box sx={{ borderBottom: `1px solid ${designTokens.color.border.subtle}`, pb: 2 }}>
            <Typography component="h1" variant="h4">
              Suzumemoの更新履歴
            </Typography>
            <Typography sx={{ color: designTokens.color.text.secondary, mt: 1 }} variant="body1">
              最近の新機能や改善内容をお知らせします。
            </Typography>
          </Box>
          <ProductUpdateList productUpdates={productUpdates} />
          <Box
            sx={{
              pt: 2,
              borderTop: `1px solid ${designTokens.color.border.subtle}`,
            }}
          >
            <Typography sx={{ color: designTokens.color.text.secondary }} variant="caption">
              Version {appVersion}
            </Typography>
          </Box>
          <Box
            sx={{
              "& a": {
                alignItems: "center",
                borderRadius: designTokens.radius.sm,
                display: "inline-flex",
                justifyContent: "center",
                minHeight: designTokens.size.buttonMinHeightSp,
                minWidth: designTokens.size.buttonMinHeightSp,
              },
              "@media (prefers-reduced-motion: reduce)": {
                "& a": { transition: "none" },
              },
            }}
          >
            <SiteCreditsFooter variant="ja" />
          </Box>
        </Stack>
      </Box>
    </Box>
  );
}
