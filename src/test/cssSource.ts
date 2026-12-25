import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** repo 内の CSS ファイルをテキストで読む（例: `src/App.css`）。 */
export function readCssSource(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

export function closingBraceIndex(source: string, from: number): number {
  let depth = 1;
  for (let i = from; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error("閉じ括弧が見つかりません");
}

/**
 * `header`（例: `@media (prefers-reduced-motion: reduce)`）で始まるブロックの本体を、
 * 対応する閉じ括弧まで全て取り出す。入れ子のブロックは本体に含めたまま返す。
 */
export function atRuleBlockBodies(source: string, header: string): string[] {
  const bodies: string[] = [];
  let cursor = 0;
  for (let start = source.indexOf(header); start !== -1; start = source.indexOf(header, cursor)) {
    const bodyStart = source.indexOf("{", start) + 1;
    const bodyEnd = closingBraceIndex(source, bodyStart);
    bodies.push(source.slice(bodyStart, bodyEnd));
    cursor = bodyEnd + 1;
  }
  return bodies;
}

/** `@media`・`@container` 等のブロックを全て取り除き、どの条件にも入らない CSS だけを返す。 */
export function stripAtRuleBlocks(cssSource: string): string {
  // コメント内の `@` をブロックの始まりと取り違えないよう、先にコメントを除く
  const source = cssSource.replace(/\/\*[\s\S]*?\*\//g, "");
  let top = "";
  let cursor = 0;
  for (let start = source.indexOf("@", cursor); start !== -1; start = source.indexOf("@", cursor)) {
    const bodyStart = source.indexOf("{", start);
    const statementEnd = source.indexOf(";", start);
    // `@import ...;` のように本体を持たない規則は取り除かない
    if (bodyStart === -1 || (statementEnd !== -1 && statementEnd < bodyStart)) {
      top += source.slice(cursor, statementEnd + 1);
      cursor = statementEnd + 1;
      continue;
    }
    top += source.slice(cursor, start);
    cursor = closingBraceIndex(source, bodyStart + 1) + 1;
  }
  return top + source.slice(cursor);
}

function normalizeSelector(selector: string): string {
  return selector.replace(/\s+/g, " ").trim();
}

/** 入れ子を含まない本体から「セレクタ { 宣言 }」の組を取り出す。コメントは除く。 */
export function cssRules(body: string): { selectors: string[]; declarations: string }[] {
  const withoutComments = body.replace(/\/\*[\s\S]*?\*\//g, "");
  return Array.from(withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g), (match) => ({
    selectors: match[1].split(",").map(normalizeSelector),
    declarations: match[2],
  }));
}

/**
 * セレクタの並びに `selector` そのものを含む規則の宣言を、全てつないで返す。
 * `.a .b` を指定しても `.a .b .c` や `.a-b` の規則は含めない。
 */
export function declarationsOf(body: string, selector: string): string {
  const target = normalizeSelector(selector);
  return cssRules(body)
    .filter((rule) => rule.selectors.includes(target))
    .map((rule) => rule.declarations)
    .join("\n");
}
