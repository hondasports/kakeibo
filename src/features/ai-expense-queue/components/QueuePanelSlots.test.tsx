import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "./AiExpenseQueuePanelTestMocks";
import { renderWithProviders } from "../../../test/render";
import { queueItems } from "../../receipt-review/utils/testFixtures";
import { AiExpenseQueuePanelProvider } from "../context/AiExpenseQueuePanelContext";
import { QueuePanelRegistered } from "./QueuePanelSlots";

function renderRegisteredSlot(items: typeof queueItems) {
  return renderWithProviders(
    <AiExpenseQueuePanelProvider initialItems={items}>
      <QueuePanelRegistered className="input-workbench-queue-registered input-workbench-queue-block" />
    </AiExpenseQueuePanelProvider>,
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
