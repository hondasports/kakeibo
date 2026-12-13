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

const processingActiveItem = {
  ...queueItems[0],
  id: "job-processing",
  fileName: "processing-receipt.png",
  status: "analyzing" as const,
};

const mixedActiveItems = [
  processingActiveItem,
  queueItems[0],
  queueItems[1],
  secondReviewItem,
  queueItems[2],
];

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

  it("SPでは件数と開閉ボタン以外のキュー操作部を初期状態で折りたたむ", () => {
    renderActiveSlot(mixedActiveItems);

    const toggle = screen.getByRole("button", { name: "確認する（2件）" });
    expect(screen.getByText("読み取り中 1件")).toBeInTheDocument();
    expect(screen.getByText("確認待ち 2件")).toBeInTheDocument();
    expect(screen.getByText("登録できます 1件")).toBeInTheDocument();
    expect(screen.getByText("読み取り失敗 1件")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const controlsId = toggle.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "読み取り中" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "確認待ち" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "登録できます" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "読み取り失敗" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "未登録の画像をクリア（5件）" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /まとめて登録/ })).not.toBeInTheDocument();
  });

  it("SPでは開閉ボタンをキーボードで操作でき、名前を変えずにaria-expandedで状態を伝える", async () => {
    const user = userEvent.setup();
    renderActiveSlot(mixedActiveItems);

    const toggle = screen.getByRole("button", { name: "確認する（2件）" });
    toggle.focus();
    expect(toggle).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "確認する（2件）" })).toBe(toggle);
    const reviewRegion = await screen.findByRole("region", { name: "確認待ち" });
    expect(within(reviewRegion).getByText("review-payment.png")).toBeVisible();
    expect(screen.getByRole("region", { name: "読み取り中" })).toBeVisible();
    expect(screen.getByRole("region", { name: "登録できます" })).toBeVisible();
    expect(screen.getByRole("region", { name: "読み取り失敗" })).toBeVisible();
    expect(screen.getByRole("button", { name: "未登録の画像をクリア（5件）" })).toBeVisible();

    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "確認する（2件）" })).toBe(toggle);
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "読み取り中" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "確認待ち" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "登録できます" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "読み取り失敗" })).not.toBeInTheDocument();
    });
  });

  it("SPでは確認待ちが0件でも登録できますや読み取り失敗だけなら下書きを見るボタンで開閉できる", async () => {
    const user = userEvent.setup();
    renderActiveSlot([processingActiveItem, queueItems[0], queueItems[2]]);

    const toggle = screen.getByRole("button", { name: "下書きを見る（3件）" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "読み取り中" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "登録できます" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "読み取り失敗" })).not.toBeInTheDocument();

    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "下書きを見る（3件）" })).toBe(toggle);
    expect(screen.getByRole("region", { name: "読み取り中" })).toBeVisible();
    expect(screen.getByRole("region", { name: "登録できます" })).toBeVisible();
    expect(screen.getByRole("region", { name: "読み取り失敗" })).toBeVisible();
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

  it("PCではキュー操作部を折りたたまない", () => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    renderActiveSlot(mixedActiveItems);

    const confirmButton = screen.getByRole("button", { name: "確認する（2件）" });
    expect(confirmButton).not.toHaveAttribute("aria-expanded");
    expect(confirmButton).not.toHaveAttribute("aria-controls");
    expect(screen.getByRole("region", { name: "読み取り中" })).toBeVisible();
    expect(screen.getByRole("region", { name: "確認待ち" })).toBeVisible();
    expect(screen.getByRole("region", { name: "登録できます" })).toBeVisible();
    expect(screen.getByRole("region", { name: "読み取り失敗" })).toBeVisible();
  });
});
