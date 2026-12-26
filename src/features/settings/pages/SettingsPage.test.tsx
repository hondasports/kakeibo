import { Typography } from "@mui/material";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { MemoryRouter } from "react-router-dom";
import { SettingsPage } from "./SettingsPage";

vi.mock("../components/CategorySettingsPanel", () => ({
  CategorySettingsPanel: () => <h2>カテゴリ</h2>,
}));

vi.mock("../../group-admin", () => ({
  GroupDangerZone: () => <h2>危険な操作</h2>,
  GroupSettingsPanel: () => <h2>グループ</h2>,
  GroupSettingsProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("../components/WeekDaySettingsPanel", () => ({
  WeekDaySettingsPanel: () => <h2>週の設定</h2>,
}));

vi.mock("../components/MonthlyBudgetSettingsPanel", () => ({
  MonthlyBudgetSettingsPanel: () => <h2>月予算</h2>,
}));

vi.mock("../components/MonthlyIncomeSettingsPanel", () => ({
  MonthlyIncomeSettingsPanel: () => <h2>月収入</h2>,
}));
vi.mock("../components/NotificationSettingsPanel", () => ({
  NotificationSettingsPanel: () => <h2>通知設定</h2>,
}));

vi.mock("../components/LineLinkSettingsPanel", () => ({
  LineLinkSettingsPanel: () => <h2>LINE連携</h2>,
}));

vi.mock("../components/RecurringRulesPanel", () => ({
  RecurringRulesPanel: () => <h2>いつもの支出・収入</h2>,
}));

describe("SettingsPage", () => {
  it("開発時は設定から試作チャットの専用ページを開ける", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "AIレシートチャットを試す" })).toHaveAttribute(
      "href",
      "/settings/receipt-chat-lab",
    );
  });

  it("h1 見出し「設定」が表示される", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "設定", level: 1 })).toBeInTheDocument();
  });

  it("h1 見出しはページ見出し（typography.h4）の大きさで、セクション見出し（h5）より大きい", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    // jsdom は rem を px に変換して返すため、同じ theme の variant を描いた見本と比べる
    renderWithProviders(
      <>
        <Typography data-testid="sample-h4" variant="h4">
          見本
        </Typography>
        <Typography data-testid="sample-h5" variant="h5">
          見本
        </Typography>
      </>,
    );
    const fontSizeOf = (element: HTMLElement) => window.getComputedStyle(element).fontSize;

    const pageHeading = screen.getByRole("heading", { name: "設定", level: 1 });
    const sectionHeading = screen.getByRole("heading", { name: "データの書き出し", level: 2 });
    expect(fontSizeOf(screen.getByTestId("sample-h4"))).not.toBe(
      fontSizeOf(screen.getByTestId("sample-h5")),
    );
    expect(fontSizeOf(pageHeading)).toBe(fontSizeOf(screen.getByTestId("sample-h4")));
    expect(fontSizeOf(sectionHeading)).toBe(fontSizeOf(screen.getByTestId("sample-h5")));
  });

  it("台帳内ボタンは操作しても波紋を表示しない", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    const exportLink = screen.getByRole("link", { name: "書き出し画面へ" });
    await user.click(exportLink);
    expect(exportLink.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("単一の設定台帳に説明と2つのまとまり・12セクションを順番どおり表示する", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("グループやカテゴリ、週の設定を確認・管理します。"),
    ).toBeInTheDocument();

    const ledger = screen.getByTestId("settings-ledger");
    expect(ledger).toBeVisible();
    expect(ledger.querySelectorAll(".settings-ledger-section")).toHaveLength(12);
    expect(
      within(ledger)
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "この家計簿",
      "グループ",
      "カテゴリ",
      "いつもの支出・収入",
      "月予算",
      "自分の設定",
      "週の設定",
      "月収入",
      "通知設定",
      "LINE連携",
      "データの書き出し",
      "アカウント",
      "危険な操作",
    ]);
  });

  it("共有設定と個人設定を名前付きのまとまりに分ける", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    const sharedGroup = screen.getByRole("region", { name: "この家計簿" });
    expect(
      within(sharedGroup)
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["この家計簿", "グループ", "カテゴリ", "いつもの支出・収入", "月予算"]);

    const personalGroup = screen.getByRole("region", { name: "自分の設定" });
    expect(
      within(personalGroup)
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["自分の設定", "週の設定", "月収入", "通知設定", "LINE連携"]);
  });

  it("書き出しとアカウントの並びに使い方への1行リンクを置く", () => {
    renderWithProviders(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    const guideLink = screen.getByRole("link", { name: "使い方を見る" });
    expect(guideLink).toHaveAttribute("href", "/guide");
    expect(guideLink.closest(".settings-ledger-section")).toHaveTextContent("使い方を見る");
    expect(guideLink.closest("section")).toBeNull();
  });
});
