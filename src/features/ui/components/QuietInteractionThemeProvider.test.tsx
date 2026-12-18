import { useState } from "react";
import { Alert, Box, Button, Collapse, Fade, Snackbar } from "@mui/material";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { QuietInteractionThemeProvider } from "./QuietInteractionThemeProvider";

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

function FadeProbe() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen((current) => !current)}>表示を切り替える</Button>
      <Fade in={open}>
        <Box data-testid="fade-content">表示した内容</Box>
      </Fade>
    </>
  );
}

describe("QuietInteractionThemeProvider", () => {
  it("内側のcontainedボタンは影を付けない", () => {
    renderWithProviders(
      <QuietInteractionThemeProvider>
        <Button variant="contained">保存する</Button>
      </QuietInteractionThemeProvider>,
    );

    expect(screen.getByRole("button", { name: "保存する" })).toHaveClass(
      "MuiButton-disableElevation",
    );
  });

  it("開閉のイージングにdesignTokens.motionを使う", async () => {
    mockPrefersReducedMotion(false);
    const user = userEvent.setup();
    renderWithProviders(
      <QuietInteractionThemeProvider>
        <CollapseProbe />
      </QuietInteractionThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionTimingFunction).toBe("cubic-bezier(0.25, 0.1, 0.25, 1)");
  });

  // Collapse の既定の時間は theme を読まない（MUI の固定値）ため、theme の時間を読む Fade で確かめる
  it("表示と非表示の時間にdesignTokens.motionを使う", async () => {
    mockPrefersReducedMotion(false);
    const user = userEvent.setup();
    renderWithProviders(
      <QuietInteractionThemeProvider>
        <FadeProbe />
      </QuietInteractionThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "表示を切り替える" }));
    const faded = screen.getByTestId("fade-content");
    expect(faded.style.transition).toContain(`${designTokens.motion.duration.medium}ms`);

    await user.click(screen.getByRole("button", { name: "表示を切り替える" }));
    expect(faded.style.transition).toContain(`${designTokens.motion.duration.short}ms`);
  });

  it("prefers-reduced-motionでは開閉を0msにする", async () => {
    mockPrefersReducedMotion(true);
    const user = userEvent.setup();
    renderWithProviders(
      <QuietInteractionThemeProvider>
        <CollapseProbe />
      </QuietInteractionThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("0ms");
  });

  it("prefers-reduced-motionでは通知を0msで表示する", () => {
    mockPrefersReducedMotion(true);
    renderWithProviders(
      <QuietInteractionThemeProvider>
        <Snackbar open>
          <Alert severity="success">保存しました</Alert>
        </Snackbar>
      </QuietInteractionThemeProvider>,
    );

    expect(screen.getByRole("alert").style.transition).toContain("0ms");
  });
});
