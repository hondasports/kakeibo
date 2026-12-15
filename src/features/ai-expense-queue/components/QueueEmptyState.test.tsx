import { screen } from "@testing-library/react";
import { describe, it } from "vitest";
import { expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { QueueEmptyState } from "./QueueEmptyState";

describe("QueueEmptyState", () => {
  it("画像を読み取るボタンはfocus-visibleの輪郭を持つ", () => {
    renderWithProviders(<QueueEmptyState onAddReceipt={() => {}} />);

    expectFocusVisibleOutline(screen.getByRole("button", { name: "画像を読み取る" }));
  });
});
