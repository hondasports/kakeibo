import { describe, expect, it } from "vitest";
import { designTokens, rootCssVariables } from "./designTokens";
import { theme } from "./theme";

// 値そのものは designTokens.ts が正本。ここでは値を書き写さず、CSS 変数と theme への導出だけを確かめる。
function hexToChannels(hex: string) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(" ");
}

function relativeLuminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((index) => {
    const srgb = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string) {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("designTokens", () => {
  it("exposes shared CSS variables for app layout styles", () => {
    expect(rootCssVariables["--color-surface-canvas"]).toBe(designTokens.color.surface.canvas);
    expect(rootCssVariables["--color-brand-coral"]).toBe(designTokens.color.brand.coral);
    expect(rootCssVariables["--color-surface-canvas-rgb"]).toBe(
      hexToChannels(designTokens.color.surface.canvas),
    );
    expect(rootCssVariables["--color-surface-panel-rgb"]).toBe(
      hexToChannels(designTokens.color.surface.panel),
    );
    expect(rootCssVariables["--color-border-subtle"]).toBe(designTokens.color.border.subtle);
    expect(rootCssVariables["--space-lg"]).toBe(designTokens.space.lg);
    expect(rootCssVariables["--layout-content-max-width"]).toBe(
      designTokens.layout.contentMaxWidth,
    );
  });
});

describe("typography tokens", () => {
  it("uses Zen Kaku Gothic New as the primary face for both MUI and CSS", () => {
    expect(designTokens.typography.fontFamily.startsWith('"Zen Kaku Gothic New"')).toBe(true);
    expect(rootCssVariables["--font-family-sans"]).toBe(designTokens.typography.fontFamily);
    expect(theme.typography.fontFamily).toBe(designTokens.typography.fontFamily);
  });

  it("keeps secondary text at WCAG AA contrast on every surface token", () => {
    for (const background of Object.values(designTokens.color.surface)) {
      expect(contrastRatio(designTokens.color.text.secondary, background)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});

describe("motion tokens", () => {
  it("exposes quiet motion durations and easing without long or spring tokens", () => {
    const { duration, easing } = designTokens.motion;
    expect(duration.short).toBe(150);
    expect(duration.medium).toBe(200);
    expect("long" in duration).toBe(false);
    expect("spring" in designTokens.motion).toBe(false);
    expect(rootCssVariables["--motion-duration-short"]).toBe(`${duration.short}ms`);
    expect(rootCssVariables["--motion-duration-medium"]).toBe(`${duration.medium}ms`);
    expect("--motion-duration-long" in rootCssVariables).toBe(false);
    expect(rootCssVariables["--motion-easing-standard"]).toBe(
      `cubic-bezier(${easing.standard.join(", ")})`,
    );
  });
});

describe("theme", () => {
  it("derives its base palette and shape from design tokens", () => {
    expect(theme.palette.primary.main).toBe(designTokens.color.primary.main);
    expect(theme.palette.background.default).toBe(designTokens.color.surface.canvas);
    expect(theme.palette.divider).toBe(designTokens.color.border.subtle);
    expect(`${theme.shape.borderRadius}px`).toBe(designTokens.radius.md);
  });
});
