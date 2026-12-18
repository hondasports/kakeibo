import { Button, Checkbox, IconButton, Switch } from "@mui/material";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { designTokens } from "./designTokens";
import { expectFocusVisibleOutline } from "./test/cssText";
import { renderWithProviders } from "./test/render";
import { theme } from "./theme";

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
});
