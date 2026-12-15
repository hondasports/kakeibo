import { MemoryRouter } from "react-router-dom";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { designTokens } from "../../../designTokens";
import { collectEmotionDeclarations } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { SystemAdminHomePage } from "./SystemAdminHomePage";

const adminLinkLabels = [
  "ユーザーを検索",
  "グループ削除ジョブ",
  "グループを検索",
  "システム管理者を管理",
  "通知設定",
  "監査ログを確認",
];

describe("SystemAdminHomePage", () => {
  it("6つの管理リンクはinline-flexでSPの高さ44pxを確保し、フォーカス輪郭を保つ", () => {
    renderWithProviders(
      <MemoryRouter>
        <SystemAdminHomePage />
      </MemoryRouter>,
    );

    for (const label of adminLinkLabels) {
      const link = screen.getByRole("link", { name: label });
      const declarations = collectEmotionDeclarations(link);
      expect(declarations).toMatch(/display:\s*inline-flex/);
      expect(declarations).toMatch(
        new RegExp(`min-height:\\s*${designTokens.size.buttonMinHeightSp}`),
      );
      expect(declarations).toMatch(/outline:\s*2px solid/);
    }
  });
});
