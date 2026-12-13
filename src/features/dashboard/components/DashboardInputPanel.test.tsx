import type { ComponentProps } from "react";
import { screen } from "@testing-library/react";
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
    const { container } = renderPanel({ count: 12, status: "draft", weekStartDate: "2026-06-15" });

    expect(!!container.querySelector(".dashboard-input-panel--compact")).toBe(compact);
  });

  it("入力中かつ件数がある場合は支出・収入を入力するだけを表示する", () => {
    renderPanel({ count: 12, status: "draft", weekStartDate: "2026-06-15" });

    const inputLinks = screen.getAllByRole("link", { name: "支出・収入を入力する" });
    expect(inputLinks).toHaveLength(1);
    expect(inputLinks[0]).toHaveAttribute("href", "/weeks/current/input");
    expect(screen.queryByRole("link", { name: "入力を再開" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "新しく入力する" })).not.toBeInTheDocument();
    expect(
      screen.queryByText("これまでの記録を残したまま、今週にさらに記録を追加します"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "12 件入力済み"),
    ).toBeInTheDocument();
  });

  it("件数0の場合も支出・収入を入力するを表示する", () => {
    renderPanel({ count: 0, status: "draft", weekStartDate: "2026-06-15" });

    expect(screen.getAllByRole("link", { name: "支出・収入を入力する" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "新しく入力する" })).not.toBeInTheDocument();
  });

  it("コンパクト表示でも入力中の主ボタンは1つだけ", () => {
    stubViewportWidth(390);
    renderPanel({ count: 12, status: "draft", weekStartDate: "2026-06-15" });

    expect(screen.getAllByRole("link", { name: "支出・収入を入力する" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "入力を再開" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "新しく入力する" })).not.toBeInTheDocument();
    expect(
      screen.queryByText((_, element) => element?.getAttribute("data-value") === "12 件入力済み"),
    ).not.toBeInTheDocument();
  });

  it("完了済みの場合は今週のサマリーを見るを表示する", () => {
    renderPanel({ count: 12, status: "completed", weekStartDate: "2026-06-15" });

    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
  });

  it("読み込み中は件数とボタンの代わりにスケルトンを表示する", () => {
    renderPanel({ count: 0, isLoading: true, status: "draft", weekStartDate: "2026-06-15" });

    expect(screen.queryByRole("link", { name: "支出・収入を入力する" })).not.toBeInTheDocument();
    expect(screen.queryByText("0 件入力済み")).not.toBeInTheDocument();
  });
});
