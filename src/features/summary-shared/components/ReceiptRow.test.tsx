import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { ReceiptRow } from "./ReceiptRow";
import type { ReceiptItem } from "../types/types";

const sampleReceipt: ReceiptItem = {
  _id: "entry-001",
  date: "2026-06-21",
  type: "expense",
  shopName: "スーパーA",
  amountYen: 1280,
  categoryId: "cat-food",
  categoryName: "食費",
  categoryColor: "#AAB7C4",
  recordType: "expenseEntry",
};

describe("ReceiptRow", () => {
  it("実行環境の数値ロケールに依存せず円表示する", () => {
    const original = Number.prototype.toLocaleString;
    const locale = vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(function (
      this: number,
    ) {
      return original.call(this, "de-DE");
    });
    try {
      renderWithProviders(<ReceiptRow receipt={sampleReceipt} />);
      expect(screen.getByText("1,280円")).toBeInTheDocument();
    } finally {
      locale.mockRestore();
    }
  });
  it("dateFormatを指定すると行の日付と読み上げ名に年を出し、指定しないときは「月/日」のまま", () => {
    const { unmount } = renderWithProviders(
      <ReceiptRow dateFormat="yearMonthDay" receipt={sampleReceipt} onEdit={vi.fn()} />,
    );
    expect(screen.getByTestId("receipt-row").querySelector(".receipt-row-date")).toHaveTextContent(
      "2026/6/21",
    );
    expect(
      screen.getByRole("button", { name: "スーパーA（2026/6/21）を編集" }),
    ).toBeInTheDocument();
    unmount();

    renderWithProviders(<ReceiptRow receipt={sampleReceipt} onEdit={vi.fn()} />);
    expect(screen.getByTestId("receipt-row").querySelector(".receipt-row-date")).toHaveTextContent(
      /^6\/21$/,
    );
    expect(screen.getByRole("button", { name: "スーパーA（6/21）を編集" })).toBeInTheDocument();
  });

  it("行に常に出す操作は編集とその他の操作の2つで、複写と削除はメニューから呼び出す", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onCopy = vi.fn();
    const onDelete = vi.fn();

    renderWithProviders(
      <ReceiptRow receipt={sampleReceipt} onCopy={onCopy} onEdit={onEdit} onDelete={onDelete} />,
    );

    const row = screen.getByTestId("receipt-row");
    expect(row).toHaveClass("receipt-row");
    // 操作列の幅を超えて金額に重ならないよう、行に並べるボタンは2つに限る（Issue #1602）
    expect(
      within(row)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["スーパーA（6/21）を編集", "スーパーA（6/21）のその他の操作"]);

    // 900〜1199pxではCSSがこのspanだけを隠してアイコンのみにする。文言とaria-labelは残す
    const editButton = screen.getByRole("button", { name: "スーパーA（6/21）を編集" });
    expect(editButton).toHaveStyle({ minHeight: "44px" });
    expect(editButton.querySelector(".receipt-row-action-label")).toHaveTextContent("編集");

    const moreButton = screen.getByRole("button", { name: "スーパーA（6/21）のその他の操作" });
    expect(moreButton).toHaveStyle({ minHeight: "44px", minWidth: "44px" });
    expect(moreButton).toHaveAttribute("aria-haspopup", "menu");
    expect(moreButton).not.toHaveAttribute("aria-expanded", "true");

    await user.click(editButton);
    expect(onEdit).toHaveBeenCalledWith(sampleReceipt);

    await user.click(moreButton);
    expect(moreButton).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["複写", "削除"]);
    await user.click(
      within(menu).getByRole("menuitem", { name: "スーパーA（6/21）の内容で新規入力" }),
    );
    expect(onCopy).toHaveBeenCalledWith(sampleReceipt);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    await user.click(moreButton);
    await user.click(screen.getByRole("menuitem", { name: "スーパーA（6/21）を削除" }));
    expect(onDelete).toHaveBeenCalledWith(sampleReceipt);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it("キーボードだけでその他の操作を開き、削除を選べる", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderWithProviders(
      <ReceiptRow receipt={sampleReceipt} onCopy={vi.fn()} onDelete={onDelete} />,
    );

    screen.getByRole("button", { name: "スーパーA（6/21）のその他の操作" }).focus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    await waitFor(() =>
      expect(
        within(menu).getByRole("menuitem", { name: "スーパーA（6/21）の内容で新規入力" }),
      ).toHaveFocus(),
    );
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onDelete).toHaveBeenCalledWith(sampleReceipt);
  });

  it("weekSummaryPathを渡すと親行の日付が週次サマリーへのリンクになり、この週を見るボタンは出さない", () => {
    const weekSummaryPath = (date: string) => `/weeks/for/${date}`;
    const { unmount } = renderWithProviders(
      <MemoryRouter>
        <ReceiptRow
          dateFormat="yearMonthDay"
          receipt={sampleReceipt}
          onEdit={vi.fn()}
          weekSummaryPath={weekSummaryPath}
        />
      </MemoryRouter>,
    );

    const row = screen.getByTestId("receipt-row");
    const dateLink = within(row).getByRole("link", {
      name: "スーパーA（2026/6/21）が属する週のサマリーを見る",
    });
    expect(dateLink).toHaveAttribute("href", "/weeks/for/2026-06-21");
    expect(dateLink).toHaveTextContent("2026/6/21");
    expect(row.querySelector(".receipt-row-date")).toContainElement(dateLink);
    expect(within(row).queryByText("この週を見る")).not.toBeInTheDocument();
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    unmount();

    // 明細行は日付を出さないので、リンクも置かない
    renderWithProviders(
      <MemoryRouter>
        <ReceiptRow
          isDetail
          receipt={sampleReceipt}
          onEdit={vi.fn()}
          weekSummaryPath={weekSummaryPath}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("複写と削除のハンドラーが無ければ、その他の操作ボタンを出さない", () => {
    renderWithProviders(<ReceiptRow receipt={sampleReceipt} onEdit={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: "スーパーA（6/21）のその他の操作" }),
    ).not.toBeInTheDocument();
  });

  it("明細の長い品名は全文を参照できる", () => {
    const itemName = "牛乳、パン、卵、ヨーグルト、野菜、果物、その他の長い品名";
    renderWithProviders(<ReceiptRow isDetail receipt={{ ...sampleReceipt, itemName }} />);
    expect(screen.getByTitle(itemName)).toHaveTextContent(itemName);
  });

  it("2行を超える品名はキーボードで展開・折りたたみできる", async () => {
    const user = userEvent.setup();
    const itemName = "牛乳\nパン\n卵";
    renderWithProviders(<ReceiptRow isDetail receipt={{ ...sampleReceipt, itemName }} />);
    const toggle = screen.getByRole("button", { name: "品名をもっと見る" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "品名を閉じる" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByTestId("item-expandable-content")).toHaveTextContent("卵");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "品名をもっと見る" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("改行がなくても折り返しで3行になる品名を展開できる", async () => {
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(60);
    const original = window.getComputedStyle;
    const style = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const result = original(element, pseudo);
      if (element.getAttribute("data-testid") === "item-expand-measure") {
        Object.defineProperty(result, "lineHeight", { value: "20px", configurable: true });
      }
      return result;
    });
    try {
      renderWithProviders(
        <ReceiptRow
          isDetail
          receipt={{ ...sampleReceipt, itemName: "折り返しが必要な長い品名" }}
        />,
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "品名をもっと見る" })).toHaveAttribute(
          "aria-expanded",
          "false",
        ),
      );
      await userEvent.setup().click(screen.getByRole("button", { name: "品名をもっと見る" }));
      expect(screen.getByRole("button", { name: "品名を閉じる" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    } finally {
      height.mockRestore();
      style.mockRestore();
    }
  });

  it("品名とメモのトグルは名前で区別でき、品名だけ開閉する", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReceiptRow
        isDetail
        receipt={{ ...sampleReceipt, itemName: "牛乳\nパン\n卵", memo: "一行目\n二行目\n三行目" }}
      />,
    );
    const itemToggle = screen.getByRole("button", { name: "品名をもっと見る" });
    const memoToggle = screen.getByRole("button", { name: /^もっと見る$/ });
    expect(itemToggle).toHaveTextContent("もっと見る");
    await user.click(itemToggle);
    expect(screen.getByRole("button", { name: "品名を閉じる" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(memoToggle).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: "品名を閉じる" }));
    expect(screen.getByRole("button", { name: "品名をもっと見る" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("2行以内の品名に展開ボタンを出さない", () => {
    renderWithProviders(
      <ReceiptRow isDetail receipt={{ ...sampleReceipt, itemName: "牛乳\nパン" }} />,
    );
    expect(screen.queryByRole("button", { name: "品名をもっと見る" })).not.toBeInTheDocument();
  });

  it("短いメモは全文を表示する", () => {
    renderWithProviders(<ReceiptRow receipt={{ ...sampleReceipt, memo: "夕食の買い物" }} />);

    const nameCell = screen.getByText("食費").closest('[role="cell"]');
    expect(nameCell).toContainElement(screen.getByTestId("memo-expandable-content"));
    expect(
      screen
        .getByText("食費")
        .compareDocumentPosition(screen.getByTestId("memo-expandable-content")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("memo-expandable-content")).toHaveTextContent("メモ: 夕食の買い物");
    expect(screen.getByTestId("memo-expand-measure")).toHaveTextContent("メモ: 夕食の買い物");
    expect(screen.queryByRole("button", { name: "もっと見る" })).not.toBeInTheDocument();
  });

  it("改行3行以上のメモはトグルで展開すると全文が見える", async () => {
    const user = userEvent.setup();
    const multiLineMemo = ["あ", "い", "う", "え", "お"].join("\n");

    renderWithProviders(<ReceiptRow receipt={{ ...sampleReceipt, memo: multiLineMemo }} />);

    expect(screen.getByTestId("memo-expandable-content").textContent).toContain("メモ: あ\nい");
    expect(screen.getByTestId("memo-expandable-content").textContent).toContain("お");
    expect(screen.getByRole("button", { name: "もっと見る" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "もっと見る" }));

    expect(screen.getByRole("button", { name: "閉じる" })).toHaveAttribute("aria-expanded", "true");
  });

  it("支出にメモがない場合はラベルやプレースホルダーを表示しない", () => {
    renderWithProviders(<ReceiptRow receipt={sampleReceipt} />);
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    expect(screen.queryByText("メモ:")).not.toBeInTheDocument();
    expect(screen.queryByTestId("memo-expandable-content")).not.toBeInTheDocument();
  });
});
