import { useState } from "react";
import { Box, Button, Collapse } from "@mui/material";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { MonthlySummaryThemeProvider } from "./MonthlySummaryThemeProvider";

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

describe("MonthlySummaryThemeProvider", () => {
  it("prefers-reduced-motionでは開閉を0msにする", async () => {
    mockPrefersReducedMotion(true);
    const user = userEvent.setup();
    renderWithProviders(
      <MonthlySummaryThemeProvider>
        <CollapseProbe />
      </MonthlySummaryThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("0ms");
  });
});
