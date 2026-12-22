/** hex色をbrowserのcomputed styleが返す `rgb(r, g, b)` 表記へ変換する。 */
export function hexToRgbText(hexColor: string): string {
  const normalized = hexColor.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgb(${red}, ${green}, ${blue})`;
}
