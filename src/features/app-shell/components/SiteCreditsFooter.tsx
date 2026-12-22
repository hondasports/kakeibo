import { Link as MuiLink, Stack, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline, reducedMotionTransitionNoneSx } from "../../ui";
import { getCopyrightNotice, SITE_METADATA } from "../lib/siteMetadata";

type SiteCreditsFooterProps = {
  variant?: "default" | "ja";
};

type FooterLink = {
  label: string;
  href: string;
  external?: boolean;
};

const footerLinkSx: SxProps<Theme> = {
  borderRadius: designTokens.radius.sm,
  color: "text.secondary",
  textUnderlineOffset: "0.18em",
  "&:focus-visible": focusVisibleOutline,
};

export const siteCreditsFooterTouchTargetSx: SxProps<Theme> = {
  "& a": {
    alignItems: "center",
    borderRadius: designTokens.radius.sm,
    display: "inline-flex",
    justifyContent: "center",
    minHeight: designTokens.size.buttonMinHeightSp,
    minWidth: designTokens.size.buttonMinHeightSp,
    ...reducedMotionTransitionNoneSx,
  },
};

function FooterLinkRow({ links }: { links: FooterLink[] }) {
  return (
    <Stack
      direction="row"
      spacing={0.75}
      sx={{
        alignItems: "center",
        color: designTokens.color.text.secondary,
        flexWrap: "wrap",
        fontSize: designTokens.typography.caption.fontSize,
        justifyContent: "center",
      }}
    >
      {links.map((link, index) => (
        <Stack direction="row" key={link.label} spacing={0.75} sx={{ alignItems: "center" }}>
          {index > 0 ? (
            <Typography sx={{ color: "text.secondary" }} component="span" variant="caption">
              /
            </Typography>
          ) : null}
          {link.external ? (
            <MuiLink
              href={link.href}
              rel="noopener noreferrer"
              sx={footerLinkSx}
              target="_blank"
              underline="always"
              variant="caption"
            >
              {link.label}
            </MuiLink>
          ) : (
            <MuiLink href={link.href} sx={footerLinkSx} underline="always" variant="caption">
              {link.label}
            </MuiLink>
          )}
        </Stack>
      ))}
      <Typography sx={{ color: "text.secondary" }} component="span" variant="caption">
        /
      </Typography>
      <Typography sx={{ color: "text.secondary" }} component="span" variant="caption">
        {SITE_METADATA.serviceName}
      </Typography>
    </Stack>
  );
}

export function SiteCreditsFooter({ variant = "default" }: SiteCreditsFooterProps) {
  const links: FooterLink[] =
    variant === "ja"
      ? [
          { label: "プライバシーポリシー", href: "/privacy" },
          { label: "利用規約", href: "/terms" },
          { label: "更新履歴", href: "/updates" },
          { label: "GitHub", href: SITE_METADATA.githubProfileUrl, external: true },
        ]
      : [
          { label: "Privacy", href: "/privacy" },
          { label: "Terms", href: "/terms" },
          { label: "Updates", href: "/updates" },
          { label: "GitHub", href: SITE_METADATA.githubProfileUrl, external: true },
        ];

  return (
    <Stack
      component="footer"
      spacing={0.75}
      sx={{
        alignItems: "center",
        color: designTokens.color.text.secondary,
        textAlign: "center",
      }}
    >
      <Typography component="p" variant="caption">
        {getCopyrightNotice()}
      </Typography>
      <FooterLinkRow links={links} />
    </Stack>
  );
}
