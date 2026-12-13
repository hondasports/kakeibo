import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./AiExpenseQueuePanelTestMocks";
import { renderWithProviders } from "../../../test/render";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { queueItems } from "../../receipt-review/utils/testFixtures";
import { AiExpenseQueuePanelProvider } from "../context/AiExpenseQueuePanelContext";
import { QueuePanelActive, QueuePanelRegistered } from "./QueuePanelSlots";

function renderRegisteredSlot(items: typeof queueItems) {
  return renderWithProviders(
    <AiExpenseQueuePanelProvider initialItems={items}>
      <QueuePanelRegistered className="input-workbench-queue-registered input-workbench-queue-block" />
    </AiExpenseQueuePanelProvider>,
  );
}

function renderActiveSlot(items: typeof queueItems) {
  return renderWithProviders(
    <AiExpenseQueuePanelProvider initialItems={items}>
      <QueuePanelActive className="input-workbench-queue-active input-workbench-queue-block" />
    </AiExpenseQueuePanelProvider>,
  );
}

const secondReviewItem = {
  ...queueItems[1],
  id: "draft-review-2",
  fileName: "review-payment-2.png",
  title: "ドラッグストア",
};

function ActiveSlotWithAdditionalReviewItem() {
  const [items, setItems] = useState([queueItems[1]]);
  return (
    <>
      <button type="button" onClick={() => setItems([queueItems[1], secondReviewItem])}>
        確認待ちを増やす
      </button>
      <AiExpenseQueuePanelProvider initialItems={items}>
        <QueuePanelActive className="input-workbench-queue-active input-workbench-queue-block" />
      </AiExpenseQueuePanelProvider>
    </>
  );
}

describe("QueuePanelRegistered", () => {
  it("確認待ちだけがあり登録済みが0件のとき、登録済みブロックを描画しない", () => {
    const { container } = renderRegisteredSlot([queueItems[1]]);

    expect(container.querySelector(".input-workbench-queue-registered")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "登録済み" })).not.toBeInTheDocument();
  });

  it("登録済みが1件以上あるとき、登録済みブロックを描画する", () => {
    const { container } = renderRegisteredSlot([queueItems[1], queueItems[4]]);

    expect(container.querySelector(".input-workbench-queue-registered")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "登録済み" })).toBeInTheDocument();
  });
});

describe("QueuePanelActive の確認待ち折りたたみ", () => {
  beforeEach(() => {
    stubViewportWidth(390);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("SPでは確認待ちカード一覧を初期状態で折りたたみ、件数と開閉ボタンを表示する", () => {
    renderActiveSlot([queueItems[1], secondReviewItem]);

    const toggle = screen.getByRole("button", { name: "確認する（2件）" });
    expect(screen.getByText("確認待ち 2件")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const controlsId = toggle.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "確認待ち" })).not.toBeInTheDocument();
  });

  it("SPでは開閉ボタンをキーボードで操作でき、開閉状態をaria-expandedで伝える", async () => {
    const user = userEvent.setup();
    renderActiveSlot([queueItems[1], secondReviewItem]);

    const toggle = screen.getByRole("button", { name: "確認する（2件）" });
    toggle.focus();
    expect(toggle).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const reviewRegion = await screen.findByRole("region", { name: "確認待ち" });
    expect(within(reviewRegion).getByText("review-payment.png")).toBeVisible();

    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "確認待ち" })).not.toBeInTheDocument();
    });
  });

  it("折りたたみ中に確認待ちが増えると件数表示を更新する", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ActiveSlotWithAdditionalReviewItem />);

    expect(screen.getByRole("button", { name: "確認する（1件）" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "確認待ちを増やす" }));

    expect(screen.getByRole("button", { name: "確認する（2件）" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("確認待ち 2件")).toBeInTheDocument();
  });

  it("PCでは確認待ちカード一覧を折りたたまない", () => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    renderActiveSlot([queueItems[1], secondReviewItem]);

    const confirmButton = screen.getByRole("button", { name: "確認する（2件）" });
    expect(confirmButton).not.toHaveAttribute("aria-expanded");
    expect(confirmButton).not.toHaveAttribute("aria-controls");
    expect(screen.getByRole("region", { name: "確認待ち" })).toBeVisible();
  });
});
