import { act, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { useInputPagePrefill } from "../../expense-entry/hooks/useInputPagePrefill";
import type { ExpenseEntryPrefill } from "../../expense-entry/types/prefill";
import { AppLayout } from "./AppLayout";

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("./AppBottomNav", () => ({ AppBottomNav: () => null }));
vi.mock("./AppDrawer", () => ({ AppDrawer: () => null }));
vi.mock("./UserMenu", () => ({ UserMenu: () => null }));
vi.mock("../../expense-search", () => ({ ExpenseSearchBox: () => null }));
vi.mock("../../group-admin", () => ({ ActiveGroupLink: () => null }));

function InputPageProbe() {
  const { initialEntryDate, initialPrefill } = useInputPagePrefill({
    categoriesLoaded: false,
    weekSessionReady: false,
  });

  return (
    <div data-testid="input-page-probe">
      <span data-testid="captured-initial-entry-date">{initialEntryDate ?? "なし"}</span>
      <span data-testid="captured-prefill-title">{initialPrefill?.title ?? "なし"}</span>
    </div>
  );
}

function renderAppShell() {
  const testRouter = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <div>ホームprobe</div> },
          { path: "/weeks/current/input", element: <InputPageProbe /> },
        ],
      },
    ],
    { initialEntries: ["/"] },
  );
  renderWithProviders(<RouterProvider router={testRouter} />);
  return testRouter;
}

async function settlePageTransition() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(designTokens.motion.duration.medium + 100);
  });
}

describe("AppLayout のページ切り替え", () => {
  beforeAll(() => {
    vi.useFakeTimers();
  });

  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    useQueryMock.mockReset();
    useQueryMock.mockReturnValue({ weeklyStartDay: 1 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it("退出中の画面で入力画面を作らず、location state の初期日付を新しい入力画面へ届ける", async () => {
    const testRouter = renderAppShell();
    await settlePageTransition();

    await act(async () => {
      await testRouter.navigate("/weeks/current/input", {
        state: { initialEntryDate: "2026-06-16" },
      });
    });

    expect(screen.getByText("ホームprobe")).toBeInTheDocument();
    expect(screen.queryByTestId("input-page-probe")).not.toBeInTheDocument();

    await settlePageTransition();

    expect(screen.queryByText("ホームprobe")).not.toBeInTheDocument();
    expect(screen.getByTestId("input-page-probe")).toBeInTheDocument();
    expect(screen.getByTestId("captured-initial-entry-date")).toHaveTextContent("2026-06-16");
  });

  it("退出中の画面で入力画面を作らず、location state の複写内容を新しい入力画面へ届ける", async () => {
    const prefill: ExpenseEntryPrefill = {
      title: "スーパー北浜",
      amountYen: 4280,
      categoryId: "cat1",
    };
    const testRouter = renderAppShell();
    await settlePageTransition();

    await act(async () => {
      await testRouter.navigate("/weeks/current/input", { state: { prefill } });
    });

    expect(screen.getByText("ホームprobe")).toBeInTheDocument();
    expect(screen.queryByTestId("input-page-probe")).not.toBeInTheDocument();

    await settlePageTransition();

    expect(screen.queryByText("ホームprobe")).not.toBeInTheDocument();
    expect(screen.getByTestId("input-page-probe")).toBeInTheDocument();
    expect(screen.getByTestId("captured-prefill-title")).toHaveTextContent("スーパー北浜");
  });
});
