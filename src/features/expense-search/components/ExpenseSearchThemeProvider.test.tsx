import { useState } from "react";
import { Box, Button, Checkbox, Collapse, IconButton } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { ExpenseSearchThemeProvider } from "./ExpenseSearchThemeProvider";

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

describe("ExpenseSearchThemeProvider", () => {
  it("履歴検索内のButtonBase系の波紋を抑える", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Button>履歴検索外の操作</Button>
        <ExpenseSearchThemeProvider>
          <Button>操作する</Button>
          <IconButton aria-label="補助操作">＋</IconButton>
          <Checkbox slotProps={{ input: { "aria-label": "対象を選択" } }} />
        </ExpenseSearchThemeProvider>
      </>,
    );

    const outsideButton = screen.getByRole("button", { name: "履歴検索外の操作" });
    const button = screen.getByRole("button", { name: "操作する" });
    const iconButton = screen.getByRole("button", { name: "補助操作" });
    const checkboxInput = screen.getByRole("checkbox", { name: "対象を選択" });
    await user.click(outsideButton);
    await waitFor(() => {
      expect(outsideButton.querySelector(".MuiTouchRipple-root")).not.toBeNull();
    });

    await user.click(button);
    await user.click(iconButton);
    await user.click(checkboxInput);

    expect(button.querySelector(".MuiTouchRipple-root")).toBeNull();
    expect(iconButton.querySelector(".MuiTouchRipple-root")).toBeNull();
    expect(
      checkboxInput.closest(".MuiCheckbox-root")?.querySelector(".MuiTouchRipple-root"),
    ).toBeNull();
    expectFocusVisibleOutline(button, { selectorSuffix: ".Mui-focusVisible" });
    expectFocusVisibleOutline(iconButton, { selectorSuffix: ".Mui-focusVisible" });
  });

  it("履歴検索内のcontainedボタンは影を付けない", () => {
    renderWithProviders(
      <ExpenseSearchThemeProvider>
        <Button variant="contained">保存する</Button>
      </ExpenseSearchThemeProvider>,
    );

    expect(screen.getByRole("button", { name: "保存する" })).toHaveClass(
      "MuiButton-disableElevation",
    );
  });

  it("キーボードフォーカスの輪をthemeに有効化する", () => {
    renderWithProviders(
      <ExpenseSearchThemeProvider>
        <FocusVisibleProbe />
      </ExpenseSearchThemeProvider>,
    );

    expect(screen.getByTestId("focus-visible-outline-color")).toHaveTextContent(
      designTokens.color.primary.main,
    );
  });

  it("prefers-reduced-motionでは開閉を0msにする", async () => {
    mockPrefersReducedMotion(true);
    const user = userEvent.setup();
    renderWithProviders(
      <ExpenseSearchThemeProvider>
        <CollapseProbe />
      </ExpenseSearchThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("0ms");
  });
});
