import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { designTokens, rootCssVariables } from "./designTokens";
import {
  atRuleBlockBodies,
  declarationsOf,
  readCssSource,
  stripAtRuleBlocks,
} from "./test/cssSource";

const css = readCssSource("src/App.css");

function colorVariableOf(declarations: string) {
  return declarations.match(/color:\s*var\((--[A-Za-z0-9_-]+)\)/)?.[1] ?? "";
}

function expectTextSecondaryColor(declarations: string) {
  const variable = colorVariableOf(declarations);
  expect(variable).toBe("--color-text-secondary");
  expect(rootCssVariables[variable as `--${string}`]).toBe(designTokens.color.text.secondary);
}

describe("App.css のテキスト色変数", () => {
  it("レシート一覧ヘッダはtext.secondaryトークンに解決される", () => {
    expectTextSecondaryColor(declarationsOf(stripAtRuleBlocks(css), ".receipt-list-header"));
  });

  it("スマートフォンの週次カテゴリ行の割合はtext.secondaryトークンに解決される", () => {
    const smartphoneCss = atRuleBlockBodies(css, "@media not all and (min-width: 900px)").join(
      "\n",
    );
    expectTextSecondaryColor(declarationsOf(smartphoneCss, ".weekly-category-row > :nth-child(3)"));
  });
});

describe("production source のCSS変数参照", () => {
  it("var()で参照するCSS変数はすべてrootCssVariablesに定義されている", () => {
    const sourceRoot = resolve(process.cwd(), "src");
    const productionFiles = (
      readdirSync(sourceRoot, { recursive: true, encoding: "utf8" }) as string[]
    )
      .map((file) => file.replaceAll("\\", "/"))
      .filter(
        (file) =>
          /\.(?:css|tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith("test/"),
      );

    const undefinedReferences = productionFiles.flatMap((file) => {
      const source = readFileSync(join(sourceRoot, file), "utf8");
      return [...source.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)]
        .map((match) => match[1])
        .filter((variable) => !Object.prototype.hasOwnProperty.call(rootCssVariables, variable))
        .map((variable) => `${file}: ${variable}`);
    });

    expect(undefinedReferences).toEqual([]);
  });
});
