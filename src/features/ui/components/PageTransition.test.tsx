import { render, screen, waitFor } from "@testing-library/react";
import useMediaQuery from "@mui/material/useMediaQuery";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageTransition } from "./PageTransition";

vi.mock("@mui/material/useMediaQuery", () => ({ default: vi.fn() }));

const useMediaQueryMock = vi.mocked(useMediaQuery);

describe("PageTransition", () => {
  beforeEach(() => {
    useMediaQueryMock.mockReturnValue(false);
  });

  it("子要素をレンダリングすること", () => {
    render(
      <PageTransition>
        <div data-testid="child-content">テストコンテンツ</div>
      </PageTransition>,
    );

    expect(screen.getByTestId("child-content")).toBeInTheDocument();
  });

  it("正しいARIAラベルを持つこと", () => {
    render(
      <PageTransition>
        <div>コンテンツ</div>
      </PageTransition>,
    );

    const container = screen.getByLabelText("ページコンテンツ");
    expect(container).toBeInTheDocument();
  });

  it("カスタムクラス名を適用すること", () => {
    render(
      <PageTransition className="custom-class">
        <div>コンテンツ</div>
      </PageTransition>,
    );

    const container = screen.getByLabelText("ページコンテンツ");
    expect(container).toHaveClass("custom-class");
  });

  it("PCからSPへ切り替わってもスライドのx位置が残らない", async () => {
    useMediaQueryMock.mockReturnValue(false);
    const { rerender } = render(
      <PageTransition>
        <div>コンテンツ</div>
      </PageTransition>,
    );

    useMediaQueryMock.mockReturnValue(true);
    rerender(
      <PageTransition>
        <div>コンテンツ</div>
      </PageTransition>,
    );

    await waitFor(() => {
      const transform = screen.getByLabelText("ページコンテンツ").style.transform;
      expect(transform).not.toMatch(/translateX\(-/);
    });
  });
});
