import { useState } from "react";
import { Alert, Box, Button, Collapse, IconButton, Snackbar, Switch } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { SettingsLedgerThemeProvider } from "./SettingsLedgerThemeProvider";

const originalMatchMedia = window.matchMedia;

function mockPrefersReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

afterEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
});

function CollapseProbe() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen((current) => !current)}>開閉する</Button>
      <Collapse in={open}>
        <Box>開いた内容</Box>
      </Collapse>
    </>
  );
}

function FocusVisibleProbe() {
  const theme = useTheme();
  const focusVisible = theme.focusVisible;
  const outlineColor =
    typeof focusVisible === "object" && focusVisible !== null && "outlineColor" in focusVisible
      ? String(focusVisible.outlineColor)
      : "なし";
  return <span data-testid="focus-visible-outline-color">{outlineColor}</span>;
}

describe("SettingsLedgerThemeProvider", () => {
  it("台帳内のボタン・IconButton・Switchの波紋を抑える", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Button>台帳外の操作</Button>
        <SettingsLedgerThemeProvider>
          <Button>操作する</Button>
          <IconButton aria-label="補助操作">＋</IconButton>
          <Switch slotProps={{ input: { "aria-label": "通知を切り替える" } }} />
        </SettingsLedgerThemeProvider>
      </>,
    );

    const outsideButton = screen.getByRole("button", { name: "台帳外の操作" });
    const switchInput = screen.getByRole("switch", { name: "通知を切り替える" });
    const ledgerControls = [
      {
        clickTarget: screen.getByRole("button", { name: "操作する" }),
        rippleContainer: screen.getByRole("button", { name: "操作する" }),
      },
      {
        clickTarget: screen.getByRole("button", { name: "補助操作" }),
        rippleContainer: screen.getByRole("button", { name: "補助操作" }),
      },
      {
        clickTarget: switchInput,
        rippleContainer: switchInput.closest(".MuiSwitch-root"),
      },
    ];
    await user.click(outsideButton);
    for (const { clickTarget } of ledgerControls) {
      await user.click(clickTarget);
    }

    await waitFor(() => {
      expect(outsideButton.querySelector(".MuiTouchRipple-root")).not.toBeNull();
    });
    for (const { rippleContainer } of ledgerControls) {
      expect(rippleContainer?.querySelector(".MuiTouchRipple-root")).toBeNull();
    }
  });

  it("キーボードフォーカスの輪をthemeに有効化する", () => {
    renderWithProviders(
      <SettingsLedgerThemeProvider>
        <FocusVisibleProbe />
      </SettingsLedgerThemeProvider>,
    );

    expect(screen.getByTestId("focus-visible-outline-color")).toHaveTextContent(
      designTokens.color.primary.main,
    );
  });

  it("台帳内のcontainedボタンは影を付けない", () => {
    renderWithProviders(
      <SettingsLedgerThemeProvider>
        <Button variant="contained">保存する</Button>
      </SettingsLedgerThemeProvider>,
    );

    expect(screen.getByRole("button", { name: "保存する" })).toHaveClass(
      "MuiButton-disableElevation",
    );
  });

  it("開閉の速度とイージングにdesignTokens.motionを使う", async () => {
    mockPrefersReducedMotion(false);
    const user = userEvent.setup();
    renderWithProviders(
      <SettingsLedgerThemeProvider>
        <CollapseProbe />
      </SettingsLedgerThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("300ms");
    expect(collapse?.style.transitionTimingFunction).toBe("cubic-bezier(0.25, 0.1, 0.25, 1)");
  });

  it("prefers-reduced-motionでは開閉を0msにする", async () => {
    mockPrefersReducedMotion(true);
    const user = userEvent.setup();
    renderWithProviders(
      <SettingsLedgerThemeProvider>
        <CollapseProbe />
      </SettingsLedgerThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("0ms");
  });

  it("prefers-reduced-motionでは通知を0msで表示する", () => {
    mockPrefersReducedMotion(true);
    renderWithProviders(
      <SettingsLedgerThemeProvider>
        <Snackbar open>
          <Alert severity="success">保存しました</Alert>
        </Snackbar>
      </SettingsLedgerThemeProvider>,
    );

    expect(screen.getByRole("alert").style.transition).toContain("0ms");
  });
});
