import type { ReactNode } from "react";
import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import { designTokens } from "../../../designTokens";
import {
  focusVisibleOutline,
  reducedMotionTransitionNoneSx,
  StatusPageShell,
  type StatusPageActionColor,
  type StatusPageComponent,
  type StatusPageLabelTone,
} from "../../ui";
import { SiteCreditsFooter } from "./SiteCreditsFooter";

type PublicStatusLinkAction = {
  label: string;
  href: string;
};

type PublicStatusButtonAction = {
  label: string;
  onClick: () => void;
  color?: StatusPageActionColor;
  disabled?: boolean;
};

type PublicStatusAction = PublicStatusLinkAction | PublicStatusButtonAction;

type PublicStatusSupportingLink = {
  label: string;
  href: string;
};

type PublicStatusPageBaseProps = {
  component?: StatusPageComponent;
  label: string;
  labelTone?: StatusPageLabelTone;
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

function isLinkAction(action: PublicStatusAction): action is PublicStatusLinkAction {
  return "href" in action;
}

function renderPrimaryAction(action: PublicStatusAction) {
  const sx = {
    minHeight: designTokens.size.buttonMinHeightSp,
    px: 3,
    width: { xs: "100%", sm: "auto" },
    "&:focus-visible": focusVisibleOutline,
    ...reducedMotionTransitionNoneSx,
  };

  if (isLinkAction(action)) {
    return (
      <Button component="a" href={action.href} size="large" sx={sx} variant="contained">
        {action.label}
      </Button>
    );
  }

  return (
    <Button
      color={action.color ?? "primary"}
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
      disabled={action.disabled}
      onClick={action.onClick}
      sx={{
        color: "text.secondary",
        fontWeight: 500,
        minHeight: designTokens.size.buttonMinHeightSp,
        px: 1,
        textAlign: "center",
        textDecoration: "underline",
        textUnderlineOffset: "0.18em",
        "&:focus-visible": focusVisibleOutline,
        ...reducedMotionTransitionNoneSx,
      }}
      variant="text"
    >
      {action.label}
    </Button>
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
  const actions =
    primaryAction || secondaryAction || supportingLink ? (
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
              minHeight: designTokens.size.buttonMinHeightSp,
              px: 1,
              textUnderlineOffset: "0.18em",
              "&:focus-visible": focusVisibleOutline,
              ...reducedMotionTransitionNoneSx,
            }}
            underline="always"
            variant="body2"
          >
            {supportingLink.label}
          </MuiLink>
        ) : null}
      </Stack>
    ) : null;

  return (
    <StatusPageShell
      bottomContent={
        <>
          <AccentBars />
          {actions}
        </>
      }
      brandVisual={brandVisual}
      className="public-status-screen"
      component={component}
      description={description}
      footer={<SiteCreditsFooter variant="ja" />}
      label={label}
      labelTone={labelTone}
      role={role}
      title={title}
    >
      {children}
    </StatusPageShell>
  );
}
