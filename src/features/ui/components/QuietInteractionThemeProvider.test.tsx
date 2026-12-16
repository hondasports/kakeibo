import { Button } from "@mui/material";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { QuietInteractionThemeProvider } from "./QuietInteractionThemeProvider";

describe("QuietInteractionThemeProvider", () => {
  it("内側のButtonBaseだけ波紋を抑える", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Button>外側の操作</Button>
        <QuietInteractionThemeProvider>
          <Button>静かな操作</Button>
        </QuietInteractionThemeProvider>
      </>,
    );

    const outsideButton = screen.getByRole("button", { name: "外側の操作" });
    const quietButton = screen.getByRole("button", { name: "静かな操作" });
    await user.click(outsideButton);
    await user.click(quietButton);

    await waitFor(() => {
      expect(outsideButton.querySelector(".MuiTouchRipple-root")).not.toBeNull();
    });
    expect(quietButton.querySelector(".MuiTouchRipple-root")).toBeNull();
  });
});
