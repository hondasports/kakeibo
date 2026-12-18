import { describe, expect, it } from "vitest";
import { atRuleBlockBodies, declarationsOf, stripAtRuleBlocks } from "./cssSource";

describe("declarationsOf", () => {
  it("指定したセレクタそのものの規則の宣言だけを返す", () => {
    const css = ".queue { max-width: 100%; }\n.queue-summary .chip { max-width: 100%; }";
    expect(declarationsOf(css, ".queue")).toMatch(/max-width:\s*100%/);
    expect(declarationsOf(css, ".queue-summary")).toBe("");
  });

  it("前方一致・子孫セレクタの規則に宣言を移すと見つからない", () => {
    const css = ".queue-summary { display: flex; }\n.queue-summary .chip { flex-wrap: wrap; }";
    expect(declarationsOf(css, ".queue-summary")).not.toMatch(/flex-wrap/);
  });

  it("セレクタの並びの1つに含まれていれば宣言を返す", () => {
    const css = ".header,\n.row { color: red; }";
    expect(declarationsOf(css, ".row")).toMatch(/color:\s*red/);
  });

  it("ブロックを残したCSSを渡すと、メディアクエリの中の規則も含めて返す", () => {
    const css =
      ".queue { min-width: 0; }\n@media (max-width: 320px) { .queue { overflow: hidden; } }";
    expect(declarationsOf(css, ".queue")).toMatch(/min-width: 0/);
    expect(declarationsOf(css, ".queue")).toMatch(/overflow: hidden/);
  });

  it("コメントの中の宣言は数えない", () => {
    const css = "/* .queue { max-width: 100%; } */\n.queue { min-width: 0; }";
    expect(declarationsOf(css, ".queue")).not.toMatch(/max-width/);
  });
});

describe("stripAtRuleBlocks", () => {
  it("メディアクエリ・コンテナクエリの中の規則を取り除く", () => {
    const css =
      ".a { color: red; }\n@media (min-width: 900px) { .a { color: blue; } }\n" +
      "@container box (min-width: 1px) { .a { color: green; } }\n.b { color: black; }";
    const top = stripAtRuleBlocks(css);
    expect(declarationsOf(top, ".a")).toMatch(/red/);
    expect(top).not.toMatch(/blue|green/);
    expect(declarationsOf(top, ".b")).toMatch(/black/);
  });
});

describe("atRuleBlockBodies", () => {
  it("見出しが一致するブロックの本体だけを返し、閉じたあとの規則を含めない", () => {
    const css =
      "@media (prefers-reduced-motion: reduce) { .a { animation: none; } }\n.b { animation: none; }";
    const [body, ...rest] = atRuleBlockBodies(css, "@media (prefers-reduced-motion: reduce)");
    expect(rest).toEqual([]);
    expect(declarationsOf(body, ".a")).toMatch(/animation:\s*none/);
    expect(declarationsOf(body, ".b")).toBe("");
  });

  it("入れ子のブロックを本体に含める", () => {
    const css = "@media (min-width: 900px) { @container c (min-width: 1px) { .a { gap: 0; } } }";
    const [outer] = atRuleBlockBodies(css, "@media (min-width: 900px)");
    const [inner] = atRuleBlockBodies(outer, "@container c (min-width: 1px)");
    expect(declarationsOf(inner, ".a")).toMatch(/gap:\s*0/);
  });
});
