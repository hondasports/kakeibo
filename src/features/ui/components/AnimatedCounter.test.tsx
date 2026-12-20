import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnimatedCounter } from "./AnimatedCounter";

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

describe("AnimatedCounter", () => {
  beforeEach(() => {
    mockPrefersReducedMotion(false);
  });

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  it("初期表示で即時にフォーマット済みの数値を表示すること", () => {
    const { container } = render(<AnimatedCounter value={1234} />);

    const counter = container.querySelector('[data-value="1,234"]');
    expect(counter).toBeInTheDocument();
    expect(counter).toHaveTextContent("1,234");
  });

  it("prefixとsuffixを含めて即時に表示し、rerender時も即時に切り替えること", () => {
    const { container, rerender } = render(<AnimatedCounter value={500} prefix="¥" suffix="円" />);

    expect(container.querySelector('[data-value="¥500円"]')).toHaveTextContent("¥500円");

    rerender(<AnimatedCounter value={2500} prefix="¥" suffix="円" />);

    expect(container.querySelector('[data-value="¥2,500円"]')).toHaveTextContent("¥2,500円");
  });

  it("ライブリージョンを持たないこと", () => {
    render(<AnimatedCounter value={100} />);

    expect(document.querySelector("[aria-live]")).not.toBeInTheDocument();
    expect(document.querySelector("[aria-atomic]")).not.toBeInTheDocument();
  });

  it("reduced-motion環境でも即座に最終値を表示すること", () => {
    mockPrefersReducedMotion(true);
    const { container } = render(<AnimatedCounter value={1234} suffix="円" />);

    const counter = container.querySelector('[data-value="1,234円"]');
    expect(counter).toBeInTheDocument();
    expect(counter).toHaveTextContent("1,234円");
  });
});
