import "./MonthlySummaryPageTestMocks";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { renderWithProviders } from "../../../test/render";
import { MonthlySummaryPage } from "./MonthlySummaryPage";

vi.mock("../components/MonthlySpendingCalendar", async () => {
  const React = await import("react");
  const { Box, Button, Collapse } = await import("@mui/material");

  function MonthlySpendingCalendar() {
    const [open, setOpen] = React.useState(false);
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(Button, { onClick: () => setOpen((current) => !current) }, "開閉する"),
      React.createElement(Collapse, { in: open }, React.createElement(Box, null, "開いた内容")),
    );
  }

  return { MonthlySpendingCalendar };
});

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

describe("MonthlySummaryPage（reduced motion）", () => {
  it("prefers-reduced-motionではページ内の開閉を0msにする", async () => {
    mockPrefersReducedMotion(true);
    const user = userEvent.setup();
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "開閉する" }));

    const collapse = document.querySelector<HTMLElement>(".MuiCollapse-root");
    expect(collapse?.style.transitionDuration).toBe("0ms");
  });
});
