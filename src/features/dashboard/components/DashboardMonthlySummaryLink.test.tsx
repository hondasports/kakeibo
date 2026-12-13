import { screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { DashboardMonthlySummaryLink } from "./DashboardMonthlySummaryLink";

const useQueryMock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

describe("DashboardMonthlySummaryLink", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
    useQueryMock.mockReturnValue(undefined);
  });

  it("指定した月次サマリーへのリンクを表示する", () => {
    renderWithProviders(
      <MemoryRouter>
        <DashboardMonthlySummaryLink month="2025-08" />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "今月の月次サマリーを見る" })).toHaveAttribute(
      "href",
      "/months/2025-08",
    );
  });

  it("月予算を超過している場合はリンクの下に状況を表示する", () => {
    useQueryMock.mockImplementation((...args: unknown[]) => {
      const queryArgs = args[1] as { month?: string } | undefined;
      if (queryArgs?.month) {
        return { totalAmountYen: 120_000 };
      }
      return { monthlyBudgetYen: 100_000 };
    });

    renderWithProviders(
      <MemoryRouter>
        <DashboardMonthlySummaryLink month="2025-08" />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText("月予算の状況")).toHaveTextContent(
      "月予算を 20,000円 超過しています",
    );
  });
});
