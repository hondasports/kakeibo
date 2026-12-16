import { MemoryRouter } from "react-router-dom";
import { Typography } from "@mui/material";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { LegalDocumentLayout, LegalSection } from "./LegalDocumentLayout";

function renderLayout(props?: { lastRevisedDate?: string }) {
  return renderWithProviders(
    <MemoryRouter>
      <LegalDocumentLayout
        effectiveDate="2026年6月26日"
        lastRevisedDate={props?.lastRevisedDate}
        title="利用規約"
      >
        <LegalSection title="運営者">
          <Typography variant="body1">運営者情報</Typography>
        </LegalSection>
      </LegalDocumentLayout>
    </MemoryRouter>,
  );
}

describe("LegalDocumentLayout", () => {
  it("改定済みなら最終改定日を併記する", () => {
    renderLayout({ lastRevisedDate: "2026年10月1日" });

    expect(screen.getByText(/最終改定日: 2026年10月1日/)).toBeInTheDocument();
  });

  it("本文幅を抑え、節見出しと本文の強弱を文字サイズと太さで付ける", () => {
    const { container } = renderLayout();

    const appMain = container.querySelector(".app-main");
    expect(appMain).not.toBeNull();
    expect(getComputedStyle(appMain!).maxWidth).toBe("640px");
    expect(container.querySelector("article")).not.toBeNull();

    const sectionHeading = screen.getByRole("heading", { level: 2, name: "運営者" });
    expect(getComputedStyle(sectionHeading).fontSize).toBe("20px");
    expect(getComputedStyle(sectionHeading).fontWeight).toBe("700");

    const body = screen.getByText("運営者情報");
    expect(getComputedStyle(body).fontSize).toBe("16px");
    expect(getComputedStyle(body).fontWeight).toBe("400");
    expect(getComputedStyle(body).lineHeight).toBe("28px");
  });

  it("目次はlistStyleを消しても一覧として伝え、各節はsectionとしてアンカーを持つ", () => {
    renderLayout();

    const toc = screen.getByRole("navigation", { name: "目次" });
    const tocList = within(toc).getByRole("list");
    expect(tocList).toHaveAttribute("role", "list");
    expect(within(tocList).getByRole("link", { name: "運営者" })).toHaveAttribute(
      "href",
      "#運営者",
    );

    expect(document.getElementById("運営者")?.tagName).toBe("SECTION");
  });

  it("フラグメント付きで開いたとき対象の節へスクロールする", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.location.hash = "#運営者";

    renderLayout();

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    window.location.hash = "";
  });
});
