import { Box, Paper, Stack, Typography } from "@mui/material";
import type { ReceiptReviewDraft } from "../../shared";
import { yen } from "./labHelpers";

type ReceiptImagePreviewProps = {
  draft: ReceiptReviewDraft;
  imageDataUrl?: string | null;
  variant: "aside" | "collapsible";
};

function SyntheticReceiptPaper({ draft }: { draft: ReceiptReviewDraft }) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        bgcolor: "background.paper",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: "0.78rem",
        lineHeight: 1.6,
        borderStyle: "dashed",
      }}
    >
      <Stack spacing={1}>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
          --- 架空レシート控え（プレビュー） ---
        </Typography>
        <Box sx={{ textAlign: "center", fontWeight: 700 }}>
          {draft.shopName?.trim() || "（店名かすれ・未読取）"}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
          {draft.date ?? "日付未読取"}
        </Typography>
        <Box sx={{ borderTop: "1px dashed", borderColor: "divider", pt: 1 }}>
          {draft.items.map((item) => (
            <Box
              key={item.id}
              sx={{ display: "flex", justifyContent: "space-between", gap: 1, py: 0.25 }}
            >
              <span>{item.itemName}</span>
              <span>{yen(item.amountYen)}</span>
            </Box>
          ))}
        </Box>
        <Box
          sx={{
            borderTop: "1px dashed",
            borderColor: "divider",
            pt: 1,
            display: "flex",
            justifyContent: "space-between",
            fontWeight: 700,
          }}
        >
          <span>合計</span>
          <span>{yen(draft.amountYen)}</span>
        </Box>
      </Stack>
    </Paper>
  );
}

/** Matches ReviewReceiptImageAside / ReviewReceiptImageCollapsible in the main ReviewDialog. */
export function ReceiptImagePreview({ draft, imageDataUrl, variant }: ReceiptImagePreviewProps) {
  const content = imageDataUrl ? (
    <Box
      component="img"
      src={imageDataUrl}
      alt="架空レシート画像プレビュー"
      sx={{
        display: "block",
        width: "100%",
        maxHeight: variant === "aside" ? 560 : 320,
        objectFit: "contain",
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.default",
      }}
    />
  ) : (
    <SyntheticReceiptPaper draft={draft} />
  );

  if (variant === "aside") {
    return (
      <Box
        sx={{
          display: { xs: "none", md: "block" },
          position: "sticky",
          top: 0,
        }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
          {imageDataUrl ? "添付した架空レシート画像" : "架空レシート（プレビュー）"}
        </Typography>
        {content}
      </Box>
    );
  }

  return (
    <Box
      component="details"
      sx={{
        display: { xs: "block", md: "none" },
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1.5,
        px: 1.5,
        py: 1,
        bgcolor: "background.default",
      }}
    >
      <Typography component="summary" variant="body2" sx={{ cursor: "pointer", fontWeight: 600 }}>
        {imageDataUrl ? "レシート画像を表示" : "架空レシートプレビューを表示"}
      </Typography>
      <Box sx={{ mt: 1 }}>{content}</Box>
    </Box>
  );
}
