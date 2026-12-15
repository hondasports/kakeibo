import type { ReactNode } from "react";
import { Box, Button, Link as MuiLink, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { SiteCreditsFooter } from "./SiteCreditsFooter";

type PublicStatusLinkAction = {
  label: string;
  href: string;
};

type PublicStatusButtonAction = {
  label: string;
  onClick: () => void;
  color?: "primary" | "error";
  disabled?: boolean;
};

type PublicStatusAction = PublicStatusLinkAction | PublicStatusButtonAction;

type PublicStatusLabelTone = "neutral" | "error";

type PublicStatusSupportingLink = {
  label: string;
  href: string;
};

type PublicStatusPageBaseProps = {
  component?: "main" | "div";
  label: string;
  labelTone?: PublicStatusLabelTone;
  title: string;
  description: string;
  brandVisual?: ReactNode;
  role?: string;
  children?: ReactNode;
};

type PublicStatusPageActionProps =
  | {
      primaryAction?: PublicStatusAction | undefined;
      secondaryAction?: PublicStatusButtonAction | undefined;
      supportingLink?: never;
    }
  | {
      primaryAction?: PublicStatusAction | undefined;
      secondaryAction?: never;
      supportingLink?: PublicStatusSupportingLink;
    };

type PublicStatusPageProps = PublicStatusPageBaseProps & PublicStatusPageActionProps;

const focusVisibleSx = {
  outline: `2px solid ${designTokens.color.primary.main}`,
  outlineOffset: "2px",
} as const;

const reducedMotionSx = {
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

function isLinkAction(action: PublicStatusAction): action is PublicStatusLinkAction {
  return "href" in action;
}

function renderPrimaryAction(action: PublicStatusAction) {
  const sx = {
    minHeight: 44,
    px: 3,
    width: { xs: "100%", sm: "auto" },
    "&:focus-visible": focusVisibleSx,
    ...reducedMotionSx,
  };

  if (isLinkAction(action)) {
    return (
      <Button
        component="a"
        disableRipple
        href={action.href}
        size="large"
        sx={sx}
        variant="contained"
      >
        {action.label}
      </Button>
    );
  }

  return (
    <Button
      color={action.color ?? "primary"}
      disableRipple
      disabled={action.disabled}
      onClick={action.onClick}
      size="large"
      sx={sx}
      variant="contained"
    >
      {action.label}
    </Button>
  );
}

function renderSecondaryAction(action: PublicStatusButtonAction) {
  return (
    <Button
      disableRipple
      disabled={action.disabled}
      onClick={action.onClick}
      sx={{
        color: "text.secondary",
        fontWeight: 500,
        minHeight: 44,
        px: 1,
        textAlign: "center",
        textDecoration: "underline",
        textUnderlineOffset: "0.18em",
        "&:focus-visible": focusVisibleSx,
        ...reducedMotionSx,
      }}
      variant="text"
    >
      {action.label}
    </Button>
  );
}

function StatusLabel({ label, tone }: { label: string; tone: PublicStatusLabelTone }) {
  return (
    <Typography
      component="p"
      sx={{
        color: tone === "error" ? designTokens.color.error.main : designTokens.color.text.secondary,
        fontWeight: 700,
      }}
      variant="caption"
    >
      {label}
    </Typography>
  );
}

function StatusBrand() {
  return (
    <Box
      alt="Suzumemo スズメモ"
      component="img"
      src="/suzumemo-logo-lockup.svg"
      sx={{
        display: "block",
        height: "auto",
        width: "min(180px, 60vw)",
      }}
    />
  );
}

function AccentBars() {
  const bars = [
    { color: designTokens.color.brand.sparrow, width: 56 },
    { color: designTokens.color.brand.leaf, width: 36 },
    { color: designTokens.color.brand.mist, width: 24 },
  ];

  return (
    <Box
      aria-hidden
      sx={{
        display: "flex",
        gap: designTokens.space.xs,
        justifyContent: "center",
        py: 0.5,
      }}
    >
      {bars.map((bar) => (
        <Box
          key={bar.color}
          sx={{
            bgcolor: bar.color,
            borderRadius: designTokens.radius.pill,
            height: 4,
            width: bar.width,
          }}
        />
      ))}
    </Box>
  );
}

export function PublicStatusPage({
  component = "main",
  label,
  labelTone = "neutral",
  title,
  description,
  primaryAction,
  secondaryAction,
  supportingLink,
  brandVisual,
  role,
  children,
}: PublicStatusPageProps) {
  return (
    <Box className="auth-screen public-status-screen" component={component}>
      <Stack
        spacing={{ xs: 3, sm: 4 }}
        sx={{
          alignItems: "center",
          textAlign: "center",
          width: "min(100%, 560px)",
        }}
      >
        {brandVisual ?? <StatusBrand />}

        <Stack role={role} spacing={2.5} sx={{ alignItems: "center", width: "100%" }}>
          <Stack spacing={1.25} sx={{ width: "100%" }}>
            <StatusLabel label={label} tone={labelTone} />
            <Typography component="h1" variant="h4">
              {title}
            </Typography>
            <Typography color="text.secondary" variant="body1">
              {description}
            </Typography>
          </Stack>

          {children}

          <AccentBars />

          {primaryAction || secondaryAction || supportingLink ? (
            <Stack spacing={0.75} sx={{ alignItems: "center", width: "100%" }}>
              {primaryAction ? renderPrimaryAction(primaryAction) : null}
              {secondaryAction ? renderSecondaryAction(secondaryAction) : null}
              {supportingLink ? (
                <MuiLink
                  href={supportingLink.href}
                  sx={{
                    alignItems: "center",
                    borderRadius: designTokens.radius.sm,
                    color: "text.secondary",
                    display: "inline-flex",
                    fontWeight: 500,
                    justifyContent: "center",
                    minHeight: 44,
                    px: 1,
                    textUnderlineOffset: "0.18em",
                    "&:focus-visible": focusVisibleSx,
                    ...reducedMotionSx,
                  }}
                  underline="always"
                  variant="body2"
                >
                  {supportingLink.label}
                </MuiLink>
              ) : null}
            </Stack>
          ) : null}
        </Stack>

        <SiteCreditsFooter variant="ja" />
      </Stack>
    </Box>
  );
}
