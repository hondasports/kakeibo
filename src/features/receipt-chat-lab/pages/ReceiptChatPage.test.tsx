import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import type { LabReceipt, LabTurn } from "../../../../lib/domain/receiptChatLab/model";
import { ReceiptChat, ReceiptChatSample } from "./ReceiptChatPage";
import { resizeImageFileToDataUrl } from "../../../utils/imageDataUrl";

vi.mock("../../../utils/imageDataUrl", () => ({ resizeImageFileToDataUrl: vi.fn() }));

const image = "data:image/jpeg;base64,AAAA";
const receipt: LabReceipt = {
  shopName: "若葉ストア",
  date: "2026-12-26",
  totalYen: 864,
  taxNeedsReview: false,
  items: [
    { name: "食パン", amountYen: 324, category: null, memo: null },
    { name: "キッチンペーパー", amountYen: 540, category: "日用品", memo: null },
  ],
};
const update: LabTurn = {
  kind: "update",
  message: "食パンを食費に変更しました。",
  edits: [{ itemNumber: 1, category: "食費", memo: "朝ごはん用", clearMemo: false }],
};
const review: LabTurn = { kind: "review", message: "確認してください。", edits: [] };

async function start(draft: LabReceipt, turns: (LabTurn | Error)[]) {
  const user = userEvent.setup();
  const readImage = vi.fn().mockResolvedValue(draft);
  const respond = vi.fn();
  for (const turn of turns) {
    if (turn instanceof Error) respond.mockRejectedValueOnce(turn);
    else respond.mockResolvedValueOnce(turn);
  }
  vi.mocked(resizeImageFileToDataUrl).mockResolvedValue(image);
  renderWithProviders(
    <MemoryRouter>
      <ReceiptChat readImage={readImage} respond={respond} />
    </MemoryRouter>,
  );
  const conversation = within(screen.getByRole("log"));
  const file = new File(["fictional receipt image"], "wakaba.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText("レシート画像"), file);
  expect(readImage).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "画像を送信" }));
  await conversation.findByRole("img", { name: "送信したレシート" });
  expect(resizeImageFileToDataUrl).toHaveBeenCalledWith(file);
  expect(readImage).toHaveBeenCalledExactlyOnceWith({ imageDataUrl: image });

  return {
    conversation,
    respond,
    user,
    async send(message: string) {
      await user.type(screen.getByRole("textbox", { name: "メッセージ" }), message);
      await user.click(screen.getByRole("button", { name: "メッセージを送信" }));
    },
  };
}

afterEach(() => vi.clearAllMocks());

describe("試作チャット", () => {
  it.each([
    "うん。パンは食費にして、朝ごはん用ってメモして。",
    "食パンの分類を食費に変えて、備考に朝ごはん用と残して。",
  ])("1枚の画像を同じ会話内で編集して、明示操作で登録する (%s)", async (request) => {
    const { conversation, respond, user, send } = await start(receipt, [update, review]);
    expect(conversation.getByText(/若葉ストアでのお買い物/)).toHaveTextContent("864円");
    await send(request);
    expect(respond).toHaveBeenNthCalledWith(1, expect.objectContaining({ message: request }));
    expect(
      await conversation.findByRole("heading", { name: "更新した下書き" }),
    ).toBeInTheDocument();
    expect(conversation.getByText(/^メモ\s+朝ごはん用$/)).toBeInTheDocument();
    expect(conversation.queryByRole("button", { name: "この内容で登録" })).not.toBeInTheDocument();

    await send("それで登録して。");
    const confirm = await conversation.findByRole("button", { name: "この内容で登録" });
    const card = within(confirm.closest(".MuiPaper-root") as HTMLElement);
    for (const value of [/若葉ストア/, "食費", "日用品", /朝ごはん用/, "864円", "324円", "540円"]) {
      expect(card.getByText(value)).toBeInTheDocument();
    }
    expect(conversation.queryByText(/登録が完了しました/)).not.toBeInTheDocument();
    await user.click(confirm);
    expect(conversation.getByText(/登録が完了しました/)).toHaveTextContent(
      "食費 324円 ／ 日用品 540円",
    );
    expect(conversation.queryByRole("button", { name: "この内容で登録" })).not.toBeInTheDocument();
    expect(respond).toHaveBeenCalledTimes(2);
  });

  it("税・金額が未確認ならカードを出さず、対象不明の修正も反映しない", async () => {
    const { conversation, send } = await start({ ...receipt, taxNeedsReview: true }, [
      { kind: "clarify", message: "どの明細ですか？", edits: update.edits },
      review,
    ]);
    await send("それにメモを付けて。");
    expect(await conversation.findByText("どの明細ですか？")).toBeInTheDocument();
    expect(conversation.queryByRole("heading", { name: "更新した下書き" })).not.toBeInTheDocument();
    await send("それで登録して。");
    expect(await conversation.findByText(/税の内訳を確認できません/)).toBeInTheDocument();
    expect(conversation.queryByRole("button", { name: "この内容で登録" })).not.toBeInTheDocument();
  });

  it("確認後に再編集すると以前の確定ボタンを失効させる", async () => {
    const { conversation, send } = await start(receipt, [update, review, update]);
    await send("パンを食費にして。");
    await conversation.findByRole("heading", { name: "更新した下書き" });
    await send("登録して。");
    await conversation.findByRole("button", { name: "この内容で登録" });
    await send("メモを更新して。");
    expect(conversation.queryByRole("button", { name: "この内容で登録" })).not.toBeInTheDocument();
  });

  it("確認後の送信が失敗したら、変わっていない確認カードを再び操作できる", async () => {
    const { conversation, send, user } = await start(
      { ...receipt, items: [{ ...receipt.items[0], category: "食費" }, receipt.items[1]] },
      [review, new Error("network")],
    );
    await send("登録して。");
    await conversation.findByRole("button", { name: "この内容で登録" });
    await send("やっぱりメモも付けて。");
    expect(await screen.findByText(/送信できませんでした/)).toBeInTheDocument();
    await user.click(conversation.getByRole("button", { name: "この内容で登録" }));
    expect(conversation.getByText(/登録が完了しました/)).toHaveTextContent("864円");
  });

  it("明細が多くても、直前のカテゴリ提案を会話履歴としてAIに渡す", async () => {
    const items = [
      ...Array.from({ length: 39 }, (_, index) => ({
        name: `有機栽培の国産野菜${index + 1}`,
        amountYen: 100,
        category: null,
        memo: null,
      })),
      { name: "キッチンペーパー", amountYen: 540, category: "日用品", memo: null },
    ];
    const { respond, send } = await start({ ...receipt, totalYen: 4440, items }, [
      { kind: "clarify", message: "どれですか？", edits: [] },
    ]);
    await send("うん、それで。");
    const { context } = respond.mock.calls[0][0];
    expect(context[1].role).toBe("assistant");
    expect(context[1].text).toContain("キッチンペーパーは日用品に入れてよさそうですか？");
    for (const entry of context) expect(entry.text.length).toBeLessThanOrEqual(500);
  });
});

it("PreviewサンプルはAI接続なしで登録完了まで進める", async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <MemoryRouter>
      <ReceiptChatSample />
    </MemoryRouter>,
  );
  expect(screen.getByText("Preview用サンプル")).toBeInTheDocument();
  expect(screen.queryByLabelText("レシート画像")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "サンプルのレシートを送る" }));
  await user.click(screen.getByRole("button", { name: "例文を入力" }));
  await user.click(screen.getByRole("button", { name: "メッセージを送信" }));
  await screen.findByRole("heading", { name: "更新した下書き" });
  await user.click(screen.getByRole("button", { name: "例文を入力" }));
  await user.click(screen.getByRole("button", { name: "メッセージを送信" }));
  const confirm = await screen.findByRole("button", { name: "この内容で登録" });
  expect(screen.queryByText(/登録が完了しました/)).not.toBeInTheDocument();
  await user.click(confirm);
  expect(screen.getByText(/登録が完了しました/)).toHaveTextContent("864円");
  expect(resizeImageFileToDataUrl).not.toHaveBeenCalled();
});
