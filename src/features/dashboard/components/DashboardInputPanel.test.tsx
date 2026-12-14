import type { ComponentProps } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { DashboardInputPanel } from "./DashboardInputPanel";

function renderPanel(props: ComponentProps<typeof DashboardInputPanel>) {
  return renderWithProviders(
    <MemoryRouter>
      <DashboardInputPanel {...props} />
    </MemoryRouter>,
  );
}

describe("DashboardInputPanel", () => {
  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { width: 899, compact: true },
    { width: 900, compact: false },
  ])("幅$widthpxではコンパクト表示は$compact（境界はMUIのmd＝900px）", ({ width, compact }) => {
    stubViewportWidth(width);
    const { container } = renderPanel({ status: "draft", weekStartDate: "2026-06-15" });

    expect(!!container.querySelector(".dashboard-input-panel--compact")).toBe(compact);
  });

  it("入力中の主ボタンは支出・収入を入力する1つだけ", () => {
    renderPanel({ status: "draft", weekStartDate: "2026-06-15" });

    const inputLinks = screen.getAllByRole("link", { name: "支出・収入を入力する" });
    expect(inputLinks).toHaveLength(1);
    expect(inputLinks[0]).toHaveAttribute("href", "/weeks/current/input");
    expect(screen.queryByRole("link", { name: "入力を再開" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "新しく入力する" })).not.toBeInTheDocument();
    expect(screen.queryByText(/件入力済み/)).not.toBeInTheDocument();
  });

  it("コンパクト表示でも入力中の主ボタンは1つだけ", () => {
    stubViewportWidth(390);
    renderPanel({ status: "draft", weekStartDate: "2026-06-15" });

    expect(screen.getAllByRole("link", { name: "支出・収入を入力する" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "入力を再開" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "新しく入力する" })).not.toBeInTheDocument();
  });

  it("主ボタンでMUI既定の波紋を出さない", async () => {
    const user = userEvent.setup();
    renderPanel({ status: "draft", weekStartDate: "2026-06-15" });

    await user.click(screen.getByRole("link", { name: "支出・収入を入力する" }));

    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("完了済みの場合は今週のサマリーを見るを表示する", () => {
    renderPanel({ status: "completed", weekStartDate: "2026-06-15" });

    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
    expect(screen.queryByRole("link", { name: "支出・収入を入力する" })).not.toBeInTheDocument();
  });

  it("読み込み中はボタンの代わりにスケルトンを表示する", () => {
    renderPanel({ isLoading: true, status: "draft", weekStartDate: "2026-06-15" });

    expect(screen.queryByRole("link", { name: "支出・収入を入力する" })).not.toBeInTheDocument();
    expect(document.querySelectorAll(".MuiSkeleton-root").length).toBeGreaterThan(0);
  });
});
