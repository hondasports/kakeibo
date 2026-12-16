import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { NotFoundPage } from "./NotFoundPage";

describe("NotFoundPage", () => {
  it("404メッセージと1つの主ボタンを表示する", () => {
    const { container } = renderWithProviders(<NotFoundPage />);

    expect(screen.getByText("404 Not Found")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toHaveAttribute(
      "src",
      "/suzumemo-logo-lockup.svg",
    );
    expect(
      screen.getByRole("heading", { name: "お探しのページは見つかりませんでした" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /URLが変わったか、ページが移動した可能性があります。ホームからもう一度探してみてください。/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute("href", "/");
    expect(container.querySelectorAll(".MuiButton-root")).toHaveLength(1);
  });
});
