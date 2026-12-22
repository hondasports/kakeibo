import { expect } from "vitest";
import { escapeRegExp } from "../../lib/domain/common/regexp";

/**
 * document に挿入された CSS（emotion 等）のテキストを集める。
 * `<style>` のテキストノードと CSSOM（insertRule 経由）の両方を読む。
 */
export function collectDocumentCssText(): string {
  const parts: string[] = [];
  document.querySelectorAll("style").forEach((styleEl) => {
    parts.push(styleEl.textContent ?? "");
    const sheet = styleEl.sheet;
    if (sheet) {
      for (const rule of Array.from(sheet.cssRules)) {
        parts.push(rule.cssText);
      }
    }
  });
  return parts.join("\n");
}

/**
 * 要素に付いた emotion のクラス（`css-` 接頭辞）のうち、
 * `declarationPattern`（正規表現の一部）を含む規則を持つものを返す。
 * メディアクエリ内の規則も対象にする。
 */
export function findEmotionClassName(
  element: Element,
  declarationPattern: string,
): string | undefined {
  const css = collectDocumentCssText();
  return Array.from(element.classList)
    .filter((name) => name.startsWith("css-"))
    .find((name) => new RegExp(`\\.${name}\\s*\\{[^}]*${declarationPattern}`).test(css));
}

export function collectEmotionDeclarations(element: Element): string {
  const className = Array.from(element.classList).find((name) => name.startsWith("css-"));
  if (!className) return "";

  const css = collectDocumentCssText();
  const declarations: string[] = [];
  let searchStart = 0;
  while (searchStart < css.length) {
    const ruleStart = css.indexOf(`.${className}`, searchStart);
    if (ruleStart < 0) break;

    const bodyStart = css.indexOf("{", ruleStart);
    const bodyEnd = css.indexOf("}", bodyStart);
    if (bodyStart < 0 || bodyEnd < 0) break;

    const body = css.slice(bodyStart + 1, bodyEnd);
    if (body.trim()) declarations.push(body);
    searchStart = bodyEnd + 1;
  }
  return declarations.join("\n");
}

function declarationsForSelector(css: string, selector: string) {
  const declarations: string[] = [];
  let searchStart = 0;
  while (searchStart < css.length) {
    const selectorIndex = css.indexOf(selector, searchStart);
    if (selectorIndex < 0) break;
    const bodyStart = css.indexOf("{", selectorIndex);
    const bodyEnd = css.indexOf("}", bodyStart);
    if (bodyStart < 0 || bodyEnd < 0) break;
    declarations.push(css.slice(bodyStart + 1, bodyEnd));
    searchStart = bodyEnd + 1;
  }
  return declarations.join("\n");
}

/** 要素の emotion クラスに、主色の focus-visible 輪郭を示す規則があることを確かめる。 */
export function expectFocusVisibleOutline(
  element: Element,
  {
    outlineOffset = "2px",
    selectorSuffix = ":focus-visible",
    outlineColor,
  }: { outlineOffset?: string; selectorSuffix?: string; outlineColor?: string } = {},
) {
  const css = collectDocumentCssText();
  const declarations = Array.from(element.classList)
    .filter((name) => name.startsWith("css-"))
    .map((name) => declarationsForSelector(css, `.${name}${selectorSuffix}`))
    .join("\n");

  const hasOutlineShorthand = /outline:\s*2px solid/.test(declarations);
  const hasOutlineLonghand =
    /outline-style:\s*solid/.test(declarations) && /outline-width:\s*2px/.test(declarations);
  expect(hasOutlineShorthand || hasOutlineLonghand).toBe(true);
  if (outlineColor) {
    expect(declarations).toMatch(
      new RegExp(`outline-color:\\s*${escapeRegExp(outlineColor)}(?:;|\\s|$)`, "i"),
    );
  } else {
    expect(declarations).toMatch(/outline-color:/);
  }
  expect(declarations).toMatch(
    new RegExp(
      `outline-offset:\\s*(?:${escapeRegExp(outlineOffset)}(?:;|\\s|$)|calc\\(var\\(--_focusVisible-offset, 1\\) \\* ${escapeRegExp(outlineOffset)}\\))`,
    ),
  );
}

/**
 * `@media (min-width:<minWidth>)` の中で `.className` に `declarations`
 * （正規表現の一部）がある規則にマッチする正規表現を返す。
 * ブロック内の検索は `.class{...}` 1段の入れ子までに限定し、
 * メディアブロックの閉じ括弧を越えた後続ルールにはマッチしない。
 */
export function mediaMinWidthRule(
  className: string,
  minWidth: string,
  declarations: string,
): RegExp {
  return new RegExp(
    `@media \\(min-width:\\s*${minWidth}\\)\\s*\\{(?:[^{}]|\\{[^}]*\\})*\\.${className}\\s*\\{[^}]*${declarations}`,
  );
}

/** 指定classへ `@media (min-width)` ruleを作るmatcher factoryを返す。 */
export function mediaMinWidthRuleForClass(className: string) {
  return (minWidth: string, declarations: string) =>
    mediaMinWidthRule(className, minWidth, declarations);
}

/** hex色をbrowserのcomputed styleが返す `rgb(r, g, b)` 表記へ変換する。 */
export function hexToRgbText(hexColor: string): string {
  const normalized = hexColor.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgb(${red}, ${green}, ${blue})`;
}
