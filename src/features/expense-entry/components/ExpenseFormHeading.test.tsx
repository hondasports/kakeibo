import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { ExpenseFormHeading } from "./ExpenseFormHeading";

describe("ExpenseFormHeading", () => {
  it("単一入力モードでは保存後の挙動を種別に依存しない文言で説明する", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ExpenseFormHeading isMultiMode={false} />);

    await user.click(screen.getByRole("button", { name: "入力のコツ" }));

    expect(
      screen.getByText(
        "保存後も入力画面に留まり、金額などの入力欄が空に戻ります。続けて入力しても、そのまま離れてもかまいません。",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/次の入力へ進みます/)).not.toBeInTheDocument();
    expect(screen.queryByText(/店舗名と金額だけ/)).not.toBeInTheDocument();
  });
});
