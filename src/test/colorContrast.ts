import { expect } from "vitest";

export type Rgba = [number, number, number, number];
type ColorInput = string | Rgba;

/** computed style が返す `rgb(...)` / `rgba(...)` をRGBAへ読む。 */
export function parseRgba(color: string): Rgba {
  const match = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (!match) throw new Error(`rgb として読めない色です: ${color}`);
  return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] ?? 1)];
}

function colorChannels(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const value = hex[1];
    return [
      Number.parseInt(value.slice(0, 2), 16),
      Number.parseInt(value.slice(2, 4), 16),
      Number.parseInt(value.slice(4, 6), 16),
    ];
  }
  const [red, green, blue] = parseRgba(color);
  return [red, green, blue];
}

/** 半透明色を背景色へ重ねた実効色を返す。 */
export function compositeOver(foreground: Rgba, background: Rgba): Rgba {
  const alpha = foreground[3] + background[3] * (1 - foreground[3]);
  if (alpha === 0) return [0, 0, 0, 0];
  return [
    (foreground[0] * foreground[3] + background[0] * background[3] * (1 - foreground[3])) / alpha,
    (foreground[1] * foreground[3] + background[1] * background[3] * (1 - foreground[3])) / alpha,
    (foreground[2] * foreground[3] + background[2] * background[3] * (1 - foreground[3])) / alpha,
    alpha,
  ];
}

/** 未指定・transparent・alpha 0 を背景がない色として扱う。 */
export function isTransparent(color: string) {
  return color === "" || color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
}

function relativeLuminance(color: ColorInput): number {
  const channels = Array.isArray(color)
    ? (color.slice(0, 3) as [number, number, number])
    : colorChannels(color);
  const [linearRed, linearGreen, linearBlue] = channels.map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linearRed + 0.7152 * linearGreen + 0.0722 * linearBlue;
}

/** WCAGの相対輝度比を返す。 */
export function contrastRatio(foreground: ColorInput, background: ColorInput): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

/** 直接テキストを持つ span ごとの背景に対するコントラスト比を返す。 */
export function textContrasts(cell: HTMLElement, background: ColorInput) {
  const textElements = Array.from(cell.querySelectorAll<HTMLElement>("span")).filter((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    ),
  );
  expect(textElements.length).toBeGreaterThan(0);
  return textElements.map((element) => ({
    text: element.textContent,
    ratio: contrastRatio(getComputedStyle(element).color, background),
  }));
}
