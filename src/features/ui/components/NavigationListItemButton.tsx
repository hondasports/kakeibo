import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Box, ListItemButton, ListItemIcon, ListItemText, Tooltip } from "@mui/material";
import { designTokens } from "../../../designTokens";

export type NavigationItem = {
  icon: ReactNode;
  label: string;
  path: string;
};

export function NavigationListItemButton({
  collapsed = false,
  item,
  onClick,
  selected,
  showCurrentMarker = false,
  transition,
  tooltip,
  variant = "standard",
}: {
  collapsed?: boolean;
  item: NavigationItem;
  onClick?: () => void;
  selected: boolean;
  showCurrentMarker?: boolean;
  transition?: string;
  tooltip?: {
    disabled: boolean;
    title: string;
  };
  variant?: "standard" | "sidebar";
}) {
  const isSidebar = variant === "sidebar";
  const button = (
    <ListItemButton
      aria-current={selected ? "page" : undefined}
      component={Link}
      onClick={onClick}
      selected={selected}
      to={item.path}
      sx={{
        ...(isSidebar
          ? {
              justifyContent: collapsed ? "center" : "flex-start",
              px: collapsed ? 0.5 : 1.5,
              position: "relative",
            }
          : {}),
        minHeight: designTokens.size.buttonMinHeightSp,
        borderRadius: designTokens.radius.sm,
        color: selected ? "primary.dark" : "text.secondary",
        ...(transition ? { transition } : {}),
        "&:hover": {
          backgroundColor: "var(--color-surface-sunken)",
        },
        "&.Mui-selected": {
          backgroundColor: "transparent",
          color: "primary.dark",
          "&:hover": {
            backgroundColor: "var(--color-surface-sunken)",
          },
          "& .MuiListItemIcon-root": {
            color: "primary.dark",
          },
        },
        "&.Mui-focusVisible": {
          backgroundColor: "var(--color-surface-sunken)",
          outline: `2px solid ${designTokens.color.primary.main}`,
          outlineOffset: 2,
        },
        "& .MuiListItemText-primary": {
          fontSize: selected
            ? designTokens.typography.h6.fontSize
            : designTokens.typography.body2.fontSize,
          fontWeight: selected ? 800 : 500,
          lineHeight: 1.35,
        },
      }}
    >
      {selected && showCurrentMarker ? (
        <Box
          aria-hidden
          className="app-nav-current-marker"
          component="span"
          sx={{
            position: "absolute",
            bottom: 3,
            left: collapsed ? "50%" : 46,
            width: collapsed ? 24 : 32,
            height: 3,
            transform: collapsed ? "translateX(-50%)" : "none",
            borderRadius: designTokens.radius.pill,
            backgroundColor: "primary.main",
          }}
        />
      ) : null}
      <ListItemIcon
        sx={{
          minWidth: 0,
          mr: collapsed ? 0 : 1.5,
          justifyContent: "center",
          color: selected ? "primary.dark" : "text.secondary",
          ...(transition ? { transition } : {}),
          "& .MuiSvgIcon-root": {
            fontSize: designTokens.size.iconAction,
          },
        }}
      >
        {item.icon}
      </ListItemIcon>
      {!collapsed ? <ListItemText primary={item.label} /> : null}
    </ListItemButton>
  );

  if (!tooltip) return button;

  return (
    <Tooltip
      title={tooltip.title}
      placement="right"
      arrow
      disableHoverListener={tooltip.disabled}
      disableFocusListener={tooltip.disabled}
      disableTouchListener={tooltip.disabled}
    >
      {button}
    </Tooltip>
  );
}
