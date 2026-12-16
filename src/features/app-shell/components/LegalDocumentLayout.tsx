import type { ReactNode } from "react";
import { Children, isValidElement, useEffect } from "react";
import { Box, Link as MuiLink, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { SiteCreditsFooter } from "./SiteCreditsFooter";

type LegalDocumentLayoutProps = {
  title: string;
  effectiveDate: string;
  /** 最終改定日。未改定（制定日と同日）のときは表示しない */
  lastRevisedDate?: string;
  children: ReactNode;
};

type LegalSectionEntry = {
  id: string;
  title: string;
};

const focusVisibleSx = {
  outline: `2px solid ${designTokens.color.primary.main}`,
  outlineOffset: "2px",
} as const;

const reducedMotionSx = {
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

function collectSections(children: ReactNode): LegalSectionEntry[] {
  const sections: LegalSectionEntry[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement<LegalSectionProps>(child) && child.type === LegalSection) {
      sections.push({ id: child.props.id ?? child.props.title, title: child.props.title });
    }
  });
  return sections;
}

export function LegalDocumentLayout({
  title,
  effectiveDate,
  lastRevisedDate,
  children,
}: LegalDocumentLayoutProps) {
  const sections = collectSections(children);

  // /terms#節 などフラグメント付きの直接アクセスでは、
  // SPA側で要素がマウントされた後にスクロールし直す
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    try {
      const target = document.getElementById(decodeURIComponent(hash));
      target?.scrollIntoView();
    } catch {
      // 不完全なパーセントエンコードのフラグメントでは何もしない
    }
  }, []);

  const revisedDateLabel =
    lastRevisedDate && lastRevisedDate !== effectiveDate ? `／最終改定日: ${lastRevisedDate}` : "";

  return (
    <Box
      className="auth-screen"
      component="main"
      sx={{ alignContent: "start", py: { xs: 3, sm: 4 } }}
    >
      <Box className="app-main" sx={{ maxWidth: 640 }}>
        <Stack spacing={{ xs: 3, sm: 4 }}>
          <Box
            alt="Suzumemo スズメモ"
            component="img"
            src="/suzumemo-logo-lockup.svg"
            sx={{ display: "block", height: "auto", width: "min(180px, 60vw)" }}
          />

          <Box sx={{ borderBottom: `1px solid ${designTokens.color.border.subtle}`, pb: 2 }}>
            <Typography component="h1" variant="h4">
              {title}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }} variant="body2">
              制定日: {effectiveDate}
              {revisedDateLabel}
            </Typography>
          </Box>

          {sections.length > 0 ? (
            <Box component="nav" aria-label="目次">
              <Typography component="h2" variant="h6">
                目次
              </Typography>
              <Box
                component="ul"
                role="list"
                sx={{
                  columnGap: { md: 3 },
                  display: "grid",
                  gridTemplateColumns: { md: "repeat(2, minmax(0, 1fr))" },
                  listStyle: "none",
                  m: 0,
                  mt: 1,
                  p: 0,
                  rowGap: { xs: 0, md: 0.5 },
                }}
              >
                {sections.map((section) => (
                  <Box component="li" key={section.id} sx={{ minWidth: 0 }}>
                    <MuiLink
                      href={`#${section.id}`}
                      sx={{
                        alignItems: "center",
                        borderRadius: designTokens.radius.sm,
                        color: "primary.main",
                        display: "flex",
                        minHeight: { xs: designTokens.size.buttonMinHeightSp, md: 32 },
                        px: 1,
                        py: 0.5,
                        textUnderlineOffset: "0.18em",
                        width: "100%",
                        "&:focus-visible": focusVisibleSx,
                        ...reducedMotionSx,
                      }}
                      underline="hover"
                      variant="body2"
                    >
                      {section.title}
                    </MuiLink>
                  </Box>
                ))}
              </Box>
            </Box>
          ) : null}

          <Stack
            component="article"
            spacing={0}
            sx={{
              width: "100%",
              "& .MuiTypography-body1": { lineHeight: 1.75 },
              "& li + li": { mt: 0.75 },
            }}
          >
            {children}
          </Stack>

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

type LegalSectionProps = {
  title: string;
  /** 目次・アンカーリンク用のid。未指定なら title をそのまま使う */
  id?: string;
  children: ReactNode;
};

export function LegalSection({ title, id, children }: LegalSectionProps) {
  return (
    <Stack
      component="section"
      id={id ?? title}
      spacing={1.5}
      sx={{
        borderTop: `1px solid ${designTokens.color.border.subtle}`,
        mt: 3,
        pt: 2,
        scrollMarginTop: designTokens.space.xl,
      }}
    >
      <Typography component="h2" variant="h5">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}
