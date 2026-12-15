import { createRef } from "react";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { QueueHeader } from "./QueueHeader";

function renderQueueHeader() {
  const inputRef = createRef<HTMLInputElement>();
  const cameraInputRef = createRef<HTMLInputElement>();
  const retryInputRef = createRef<HTMLInputElement>();

  return renderWithProviders(
    <QueueHeader
      cameraInputRef={cameraInputRef}
      disabled={false}
      inputRef={inputRef}
      onFilesSelected={() => {}}
      onRetryFileSelected={() => {}}
      retryInputRef={retryInputRef}
    />,
  );
}

describe("QueueHeader レスポンシブ表示", () => {
  it("見出しを折り返さず、収まらないときはボタン群を次行へ回せる", () => {
    const { container } = renderQueueHeader();

    const heading = screen.getByRole("heading", { name: "レシート入力" });
    expect(heading).toHaveStyle("white-space: nowrap");

    const header = container.querySelector(".queue-header");
    expect(header).not.toBeNull();
    expect(header as HTMLElement).toHaveStyle({ flexWrap: "wrap" });

    const imageButton = screen.getByRole("button", { name: "画像を読み取る" });
    const actions = imageButton.parentElement?.parentElement;
    expect(actions).not.toBeNull();
    expect(actions as HTMLElement).toHaveStyle({ flexWrap: "wrap" });
  });

  it("AI読み取りの導線は主ボタンにしない", () => {
    renderQueueHeader();

    expect(screen.getByRole("button", { name: "画像を読み取る" })).toHaveClass(
      "MuiButton-outlined",
    );
    expect(screen.getByRole("button", { name: "カメラで撮影" })).toHaveClass("MuiButton-outlined");
  });

  it("画像追加と撮影ボタンはfocus-visibleの輪郭を持つ", () => {
    renderQueueHeader();

    expectFocusVisibleOutline(screen.getByRole("button", { name: "画像を読み取る" }));
    expectFocusVisibleOutline(screen.getByRole("button", { name: "カメラで撮影" }));
  });
});
