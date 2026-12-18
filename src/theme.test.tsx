import { Button, Checkbox, IconButton, MenuItem, Switch, TextField } from "@mui/material";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { designTokens } from "./designTokens";
import { collectDocumentCssText, expectFocusVisibleOutline } from "./test/cssText";
import { renderWithProviders } from "./test/render";
import { theme } from "./theme";

function extractAtRuleBlocks(cssText: string, atRule: string): string[] {
  const blocks: string[] = [];
  let searchIndex = 0;

  while (searchIndex < cssText.length) {
    const ruleStart = cssText.indexOf(atRule, searchIndex);
    if (ruleStart === -1) break;
    const openIndex = cssText.indexOf("{", ruleStart);
    if (openIndex === -1) break;

    let depth = 0;
    let closeIndex = -1;
    for (let index = openIndex; index < cssText.length; index += 1) {
      if (cssText[index] === "{") depth += 1;
      if (cssText[index] === "}") depth -= 1;
      if (depth === 0) {
        closeIndex = index;
        break;
      }
    }
    if (closeIndex === -1) break;

    blocks.push(cssText.slice(openIndex + 1, closeIndex));
    searchIndex = closeIndex + 1;
  }

  return blocks;
}

describe("theme", () => {
  it("ButtonBase系とSwitchの波紋を既定で止める", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Button>保存する</Button>
        <IconButton aria-label="補助操作">＋</IconButton>
        <Checkbox slotProps={{ input: { "aria-label": "確認済みにする" } }} />
        <Switch slotProps={{ input: { "aria-label": "通知を切り替える" } }} />
      </>,
    );

    await user.click(screen.getByRole("button", { name: "保存する" }));
    await user.click(screen.getByRole("button", { name: "補助操作" }));
    await user.click(screen.getByRole("checkbox", { name: "確認済みにする" }));
    await user.click(screen.getByRole("switch", { name: "通知を切り替える" }));

    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
    expect(theme.components?.MuiButtonBase?.defaultProps?.disableRipple).toBe(true);
    expect(theme.components?.MuiSwitch?.defaultProps?.disableRipple).toBe(true);
  });

  it("containedボタンの影を既定で止める", () => {
    renderWithProviders(<Button variant="contained">保存する</Button>);

    expect(theme.components?.MuiButton?.defaultProps?.disableElevation).toBe(true);
    expect(screen.getByRole("button", { name: "保存する" })).toHaveClass(
      "MuiButton-disableElevation",
    );
  });

  it("ButtonBase系のキーボードフォーカス輪郭を既定で有効にする", () => {
    renderWithProviders(<Button>フォーカス確認</Button>);

    expect(theme.focusVisible).toMatchObject({
      outlineStyle: "solid",
      outlineColor: designTokens.color.primary.main,
      outlineWidth: 2,
    });
    expectFocusVisibleOutline(screen.getByRole("button", { name: "フォーカス確認" }), {
      selectorSuffix: ".Mui-focusVisible",
    });
  });

  it("単行のOutlinedInputはSPで44px・PCで36pxの高さをthemeで持つ", () => {
    expect(theme.components?.MuiOutlinedInput?.styleOverrides?.root).toMatchObject({
      "&.MuiInputBase-sizeSmall:not(.MuiInputBase-multiline):not(.input-height-natural)": {
        minHeight: designTokens.size.inputMinHeight,
        "@media not all and (min-width: 900px)": {
          minHeight: designTokens.size.buttonMinHeightSp,
        },
        "& .MuiInputBase-input": {
          boxSizing: "border-box",
          minHeight: designTokens.size.inputMinHeight,
          paddingBottom: 0,
          paddingTop: 0,
          "@media not all and (min-width: 900px)": {
            minHeight: designTokens.size.buttonMinHeightSp,
          },
        },
      },
    });

    renderWithProviders(<TextField label="確認" />);
    const inputRoot = screen.getByLabelText("確認").closest(".MuiInputBase-root");
    expect(inputRoot).toHaveClass("MuiInputBase-sizeSmall");
    const inputRootClassName = Array.from(inputRoot?.classList ?? []).find((name) =>
      name.startsWith("css-"),
    );
    expect(inputRootClassName).toBeTruthy();

    const singleLineInputSelector = `\\.${inputRootClassName}\\.MuiInputBase-sizeSmall:not\\(\\.MuiInputBase-multiline\\):not\\(\\.input-height-natural\\)\\s+\\.MuiInputBase-input`;
    const css = collectDocumentCssText();
    expect(css).toMatch(
      new RegExp(
        `${singleLineInputSelector}\\s*\\{[^}]*box-sizing:\\s*border-box[^}]*min-height:\\s*${designTokens.size.inputMinHeight}`,
      ),
    );
    const spMediaCss = extractAtRuleBlocks(css, "@media not all and (min-width: 900px)").join("\n");
    expect(spMediaCss).not.toBe("");
    expect(spMediaCss).toMatch(
      new RegExp(
        `${singleLineInputSelector}\\s*\\{[^}]*min-height:\\s*${designTokens.size.buttonMinHeightSp}`,
      ),
    );
  });

  it("smallのSelectでは選んだ文字を縦の中央に置く", () => {
    renderWithProviders(
      <TextField label="状態" onChange={() => {}} select value="all">
        <MenuItem value="all">すべて</MenuItem>
      </TextField>,
    );

    const inputRoot = screen.getByLabelText("状態").closest(".MuiInputBase-root");
    expect(inputRoot?.querySelector(".MuiSelect-select")).not.toBeNull();
    const inputRootClassName = Array.from(inputRoot?.classList ?? []).find((name) =>
      name.startsWith("css-"),
    );
    expect(inputRootClassName).toBeTruthy();

    const selectDisplaySelector = `\\.${inputRootClassName}\\.MuiInputBase-sizeSmall:not\\(\\.MuiInputBase-multiline\\):not\\(\\.input-height-natural\\)\\s+\\.MuiInputBase-input\\.MuiSelect-select:not\\(select\\)`;
    const selectDisplayRule = collectDocumentCssText().match(
      new RegExp(`${selectDisplaySelector}\\s*\\{([^}]*)\\}`),
    )?.[1];
    expect(selectDisplayRule).toBeTruthy();
    expect(selectDisplayRule).toMatch(/display:\s*flex/);
    expect(selectDisplayRule).toMatch(/align-items:\s*center/);
  });

  it("mediumと大きい文字の単行OutlinedInputには高さルールを適用しない", () => {
    renderWithProviders(
      <>
        <TextField label="medium確認" size="medium" />
        <TextField
          label="大きい文字確認"
          size="medium"
          slotProps={{
            input: { sx: { fontSize: designTokens.typography.h4.fontSize } },
          }}
        />
        <TextField
          label="初回金額相当"
          slotProps={{
            input: {
              className: "input-height-natural",
              sx: { fontSize: designTokens.typography.h4.fontSize },
            },
          }}
        />
      </>,
    );

    const css = collectDocumentCssText();
    for (const label of ["medium確認", "大きい文字確認", "初回金額相当"]) {
      const inputRoot = screen.getByLabelText(label).closest(".MuiInputBase-root");
      const inputRootClassName = Array.from(inputRoot?.classList ?? []).find((name) =>
        name.startsWith("css-"),
      );
      expect(inputRootClassName).toBeTruthy();

      const unconditionalInputSelector = `\\.${inputRootClassName}:not\\(\\.MuiInputBase-multiline\\)\\s+\\.MuiInputBase-input`;
      expect(css).not.toMatch(new RegExp(unconditionalInputSelector));
    }
    for (const label of ["medium確認", "大きい文字確認"]) {
      expect(screen.getByLabelText(label).closest(".MuiInputBase-root")).not.toHaveClass(
        "MuiInputBase-sizeSmall",
      );
    }
    const naturalHeightRoot = screen.getByLabelText("初回金額相当").closest(".MuiInputBase-root");
    expect(naturalHeightRoot).toHaveClass("MuiInputBase-sizeSmall");
    expect(naturalHeightRoot).toHaveClass("input-height-natural");
  });
});
