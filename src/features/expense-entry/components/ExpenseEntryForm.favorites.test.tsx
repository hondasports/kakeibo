import "./ExpenseEntryFormTestMocks";
import { fireEvent, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { expectFocusVisibleOutline, findEmotionClassName } from "../../../test/cssText";
import type { ExpenseEntryFavoriteListItem } from "../types/entryFavorite";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import {
  categories,
  createExpenseEntriesMock,
  entryFavoritesQueryMock,
  saveEntryFavoriteMock,
} from "./ExpenseEntryFormTestMocks";

function createFavorite(
  overrides: Partial<ExpenseEntryFavoriteListItem>,
): ExpenseEntryFavoriteListItem {
  return {
    id: "fav-1",
    title: "スタバ",
    categoryId: "cat-food",
    amountYen: 580,
    ...overrides,
  };
}

function renderFavoriteExpenseEntryForm(
  extraProps: Partial<ComponentProps<typeof ExpenseEntryForm>> = {},
) {
  return renderWithProviders(
    <ExpenseEntryForm
      weekStartDate="2026-06-02"
      weekEndDate="2026-06-08"
      categories={categories}
      todayDate="2026-06-02"
      {...extraProps}
    />,
  );
}

function queryFavoriteRow() {
  return screen.queryByRole("group", { name: "お気に入り" });
}

function favoriteChipName(favorite: ExpenseEntryFavoriteListItem) {
  return `${favorite.title} ¥${favorite.amountYen.toLocaleString("ja-JP")}をフォームに入れる`;
}

describe("ExpenseEntryForm のお気に入りチップ行", () => {
  it("お気に入り一覧の読み込み中はチップ行を表示しない", () => {
    entryFavoritesQueryMock.mockReturnValue(undefined);
    renderFavoriteExpenseEntryForm();

    expect(queryFavoriteRow()).not.toBeInTheDocument();
  });

  it("お気に入りが0件ならチップ行を表示しない", () => {
    entryFavoritesQueryMock.mockReturnValue([]);
    renderFavoriteExpenseEntryForm();

    expect(queryFavoriteRow()).not.toBeInTheDocument();
  });

  it("1件以上なら入力欄の上に新しい順のチップ行を表示し、focus-visibleの輪郭を持つ", () => {
    const favorites = [
      createFavorite({ id: "fav-new", title: "新しい店", amountYen: 900 }),
      createFavorite({ id: "fav-middle", title: "真ん中の店", amountYen: 500 }),
      createFavorite({ id: "fav-old", title: "古い店", amountYen: 300 }),
    ];
    entryFavoritesQueryMock.mockReturnValue(favorites);
    renderFavoriteExpenseEntryForm();

    const row = screen.getByRole("group", { name: "お気に入り" });
    const amountInput = screen.getByLabelText("合計金額");
    expect(
      row.compareDocumentPosition(amountInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const buttons = within(row).getAllByRole("button");
    expect(
      buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      "新しい店 ¥900をフォームに入れる",
      "真ん中の店 ¥500をフォームに入れる",
      "古い店 ¥300をフォームに入れる",
      "お気に入りを管理",
    ]);
    expectFocusVisibleOutline(buttons[0]);
    expectFocusVisibleOutline(buttons[3]);
  });

  it("4件以上なら先頭3件だけ出し、「ほかN件」から全件入りのダイアログを開く", async () => {
    const user = userEvent.setup();
    const favorites = [
      createFavorite({ id: "fav-1", title: "1件目", amountYen: 100 }),
      createFavorite({ id: "fav-2", title: "2件目", amountYen: 200 }),
      createFavorite({ id: "fav-3", title: "3件目", amountYen: 300 }),
      createFavorite({ id: "fav-4", title: "4件目", amountYen: 400 }),
    ];
    entryFavoritesQueryMock.mockReturnValue(favorites);
    renderFavoriteExpenseEntryForm();

    const row = screen.getByRole("group", { name: "お気に入り" });
    expect(
      within(row).queryByRole("button", { name: favoriteChipName(favorites[3]) }),
    ).not.toBeInTheDocument();
    expect(
      within(row)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      favoriteChipName(favorites[0]),
      favoriteChipName(favorites[1]),
      favoriteChipName(favorites[2]),
      "ほか1件のお気に入りを開く",
    ]);

    await user.click(within(row).getByRole("button", { name: "ほか1件のお気に入りを開く" }));

    const dialog = await screen.findByRole("dialog", { name: "お気に入りから入力" });
    expect(within(dialog).getByText(/1件目/)).toBeInTheDocument();
    expect(within(dialog).getByText(/4件目/)).toBeInTheDocument();
  });

  it("4件目が増えてもチップ行の位置と形を保つ", async () => {
    const user = userEvent.setup();
    const initialFavorites = [
      createFavorite({ id: "fav-1", title: "1件目", amountYen: 100 }),
      createFavorite({ id: "fav-2", title: "2件目", amountYen: 200 }),
      createFavorite({ id: "fav-3", title: "3件目", amountYen: 300 }),
    ];
    const updatedFavorites = [
      createFavorite({ id: "fav-new", title: "新しく保存した店", amountYen: 400 }),
      ...initialFavorites,
    ];
    let currentFavorites = initialFavorites;
    entryFavoritesQueryMock.mockImplementation(() => currentFavorites);

    function FavoriteUpdateHarness() {
      const [, forceRender] = useState(0);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              currentFavorites = updatedFavorites;
              forceRender((count) => count + 1);
            }}
          >
            お気に入り一覧を更新
          </button>
          <ExpenseEntryForm
            weekStartDate="2026-06-02"
            weekEndDate="2026-06-08"
            categories={categories}
            todayDate="2026-06-02"
          />
        </>
      );
    }

    renderWithProviders(<FavoriteUpdateHarness />);

    const amountInput = screen.getByLabelText("合計金額");
    const rowBefore = screen.getByRole("group", { name: "お気に入り" });
    expect(
      rowBefore.compareDocumentPosition(amountInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(rowBefore).getAllByRole("button")).toHaveLength(4);
    expect(
      within(rowBefore)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      favoriteChipName(initialFavorites[0]),
      favoriteChipName(initialFavorites[1]),
      favoriteChipName(initialFavorites[2]),
      "お気に入りを管理",
    ]);

    await user.click(screen.getByRole("button", { name: "お気に入り一覧を更新" }));

    const rowAfter = screen.getByRole("group", { name: "お気に入り" });
    expect(
      rowAfter.compareDocumentPosition(amountInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(rowAfter).getAllByRole("button")).toHaveLength(4);
    expect(
      within(rowAfter)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      favoriteChipName(updatedFavorites[0]),
      favoriteChipName(updatedFavorites[1]),
      favoriteChipName(updatedFavorites[2]),
      "ほか1件のお気に入りを開く",
    ]);
  });

  it("3件以内では末尾の管理操作から削除用ダイアログを開ける", async () => {
    const user = userEvent.setup();
    const favorite = createFavorite({ title: "スーパー", amountYen: 1234 });
    entryFavoritesQueryMock.mockReturnValue([favorite]);
    renderFavoriteExpenseEntryForm();

    await user.click(screen.getByRole("button", { name: "お気に入りを管理" }));

    const dialog = await screen.findByRole("dialog", { name: "お気に入りから入力" });
    expect(
      within(dialog).getByRole("button", { name: "スーパーをお気に入りから削除" }),
    ).toBeInTheDocument();
  });

  it("チップを押すとフォームへ初期値だけ入り、保存はしない", async () => {
    const user = userEvent.setup();
    const favorite = createFavorite({
      title: "スタバ",
      categoryId: "cat-daily",
      amountYen: 580,
      memo: "豆乳ラテ",
    });
    entryFavoritesQueryMock.mockReturnValue([favorite]);
    renderFavoriteExpenseEntryForm();

    await user.click(screen.getByRole("button", { name: favoriteChipName(favorite) }));

    expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("スタバ");
    expect(screen.getByLabelText("合計金額")).toHaveValue("580");
    expect(screen.getByLabelText("メモ")).toHaveValue("豆乳ラテ");
    expect(screen.getByRole("option", { name: /日用品/ })).toHaveAttribute("aria-selected", "true");
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
  });

  it("チップはキーボードのEnterでもフォームへ初期値を入れられる", async () => {
    const user = userEvent.setup();
    const favorite = createFavorite({ title: "キーボード店", amountYen: 700 });
    entryFavoritesQueryMock.mockReturnValue([favorite]);
    renderFavoriteExpenseEntryForm();

    const chip = screen.getByRole("button", { name: favoriteChipName(favorite) });
    chip.focus();
    await user.keyboard("{Enter}");

    expect(screen.getByLabelText("店舗名 / 支払先")).toHaveValue("キーボード店");
    expect(screen.getByLabelText("合計金額")).toHaveValue("700");
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
  });

  it("長い表示名は視覚上省略し、金額と読み上げ用の全文を残す", () => {
    const longTitle = "とても長い店舗名のスーパー北浜店";
    const favorite = createFavorite({ title: longTitle, amountYen: 580 });
    entryFavoritesQueryMock.mockReturnValue([favorite]);
    renderFavoriteExpenseEntryForm();

    const row = screen.getByRole("group", { name: "お気に入り" });
    const chip = within(row).getByRole("button", { name: favoriteChipName(favorite) });
    const titleElement = within(chip).getByText(longTitle);

    expect(within(chip).getByText("¥580")).toBeInTheDocument();
    expect(findEmotionClassName(titleElement, "overflow:\\s*hidden")).toBeDefined();
    expect(findEmotionClassName(titleElement, "text-overflow:\\s*ellipsis")).toBeDefined();
    expect(findEmotionClassName(titleElement, "white-space:\\s*nowrap")).toBeDefined();
    expect(findEmotionClassName(row, "flex-wrap:\\s*wrap")).toBeDefined();
    expect(findEmotionClassName(row, "max-width:\\s*100%")).toBeDefined();
  });

  it("お気に入りに保存は現在の単一入力をmutationへ渡す", async () => {
    const user = userEvent.setup();
    entryFavoritesQueryMock.mockReturnValue([]);
    renderFavoriteExpenseEntryForm();

    fireEvent.change(screen.getByLabelText("店舗名 / 支払先"), { target: { value: "スーパー" } });
    fireEvent.change(screen.getByLabelText("合計金額"), { target: { value: "1234" } });
    fireEvent.change(screen.getByLabelText("メモ"), { target: { value: "週末まとめ買い" } });
    await user.click(screen.getByRole("option", { name: /日用品/ }));
    await user.click(screen.getByRole("button", { name: "お気に入りに保存" }));

    expect(saveEntryFavoriteMock).toHaveBeenCalledWith({
      title: "スーパー",
      categoryId: "cat-daily",
      amountYen: 1234,
      memo: "週末まとめ買い",
    });
    expect(await screen.findByText("お気に入りに保存しました")).toBeInTheDocument();
  });

  it("複数カテゴリの内訳入力モードではチップ行とお気に入り保存を表示しない", async () => {
    const user = userEvent.setup();
    entryFavoritesQueryMock.mockReturnValue([createFavorite({})]);
    renderFavoriteExpenseEntryForm();

    fireEvent.change(screen.getByLabelText("店舗名 / 支払先"), { target: { value: "スーパー" } });
    fireEvent.change(screen.getByLabelText("合計金額"), { target: { value: "1000" } });
    await user.click(screen.getByRole("button", { name: "カテゴリ別の内訳を追加" }));

    expect(queryFavoriteRow()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "お気に入りに保存" })).not.toBeInTheDocument();
  });
});
