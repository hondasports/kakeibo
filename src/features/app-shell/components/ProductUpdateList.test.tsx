import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { ProductUpdateList } from "./ProductUpdateList";

// 入力は生成済みJSON（src/generated/product-updates.json）と同じ形の配列を手で書き、
// 生成処理（scripts/generate-product-updates.ts）は通さない。ここでは表示側の振る舞いだけを
// 確かめる。同じバージョンの更新の掲載日が揃うことは、生成側の検証が保証する。
const sampleUpdates = [
  {
    id: "new-xyz",
    title: "X 機能を追加",
    summary: "XXXXをワンタップで入力できるようになりました。",
    version: "2026.07.11-462",
    publishedAt: "2026-07-11",
    items: ["入力欄を追加", "履歴を表示"],
  },
  {
    id: "new-abc",
    title: "Y 改善",
    summary: "Y の表示を整理しました。",
    version: "2026.07.11-458",
    publishedAt: "2026-07-11",
  },
];

function releaseHeadings() {
  return screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
}

function updateHeadings(release: HTMLElement) {
  return within(release)
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);
}

describe("ProductUpdateList", () => {
  test("renders the empty state when there are no updates", () => {
    render(<ProductUpdateList productUpdates={[]} />);

    expect(screen.getByText("まだ公開された更新履歴はありません。")).toBeInTheDocument();
    expect(
      screen.getByText("今後の新機能や改善内容はこちらでお知らせします。"),
    ).toBeInTheDocument();
  });

  test("renders product updates with title, summary, version and published date", () => {
    render(<ProductUpdateList productUpdates={sampleUpdates} />);

    expect(screen.getByRole("heading", { name: "X 機能を追加" })).toBeInTheDocument();
    expect(screen.getByText("XXXXをワンタップで入力できるようになりました。")).toBeInTheDocument();
    expect(screen.getByText("Version 2026.07.11-462")).toBeInTheDocument();
    expect(screen.getAllByText("2026年7月11日")).toHaveLength(2);
  });

  test("renders items as a list", () => {
    render(<ProductUpdateList productUpdates={sampleUpdates} />);

    expect(screen.getByText("入力欄を追加")).toBeInTheDocument();
    expect(screen.getByText("履歴を表示")).toBeInTheDocument();
  });

  test("groups updates of the same version into one release", () => {
    render(
      <ProductUpdateList
        productUpdates={[
          {
            id: "pr-1",
            title: "行の操作をまとめる",
            summary: "編集とメニューにまとめました。",
            version: "2026.11.29-98",
            publishedAt: "2026-11-29",
          },
          {
            id: "pr-2",
            title: "ツールチップにカテゴリ別の支出額を表示",
            summary: "カテゴリ別の支出額を表示します。",
            version: "2026.11.29-98",
            publishedAt: "2026-11-29",
            items: ["週別支出推移が対象"],
          },
        ]}
      />,
    );

    const releases = screen.getAllByRole("article");
    expect(releases).toHaveLength(1);
    expect(screen.getAllByText("2026年11月29日")).toHaveLength(1);
    expect(screen.getAllByText("Version 2026.11.29-98")).toHaveLength(1);
    expect(updateHeadings(releases[0])).toEqual([
      "行の操作をまとめる",
      "ツールチップにカテゴリ別の支出額を表示",
    ]);
    expect(within(releases[0]).getByText("編集とメニューにまとめました。")).toBeInTheDocument();
    expect(within(releases[0]).getByText("週別支出推移が対象")).toBeInTheDocument();
  });

  test("lists each update of a release as a list item with its title, summary and items", () => {
    render(
      <ProductUpdateList
        productUpdates={[
          {
            id: "pr-1",
            title: "行の操作をまとめる",
            summary: "編集とメニューにまとめました。",
            version: "2026.11.29-98",
            publishedAt: "2026-11-29",
          },
          {
            id: "pr-2",
            title: "ツールチップにカテゴリ別の支出額を表示",
            summary: "カテゴリ別の支出額を表示します。",
            version: "2026.11.29-98",
            publishedAt: "2026-11-29",
            items: ["週別支出推移が対象"],
          },
        ]}
      />,
    );

    const [release] = screen.getAllByRole("article");
    const [updateList] = within(release).getAllByRole("list");
    const updateItems = within(updateList)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement === updateList);
    expect(updateItems).toHaveLength(2);
    // jsdomは::markerを描画しないため、記号が出る前提（各liがlist-itemで、記号の種類がdisc）だけを確かめる。
    // 実ブラウザでの表示はE2Eで確かめていない。CIの生成JSONは空で、E2Eでは一覧が描画されないため。
    for (const item of updateItems) {
      expect(getComputedStyle(item).display).toBe("list-item");
      expect(getComputedStyle(item).listStyleType).toBe("disc");
    }

    expect(within(updateItems[0]).getByRole("heading", { level: 3 })).toHaveTextContent(
      "行の操作をまとめる",
    );
    expect(within(updateItems[0]).getByText("編集とメニューにまとめました。")).toBeInTheDocument();
    expect(within(updateItems[0]).queryByRole("list")).not.toBeInTheDocument();

    expect(within(updateItems[1]).getByRole("heading", { level: 3 })).toHaveTextContent(
      "ツールチップにカテゴリ別の支出額を表示",
    );
    expect(
      within(updateItems[1]).getByText("カテゴリ別の支出額を表示します。"),
    ).toBeInTheDocument();
    expect(
      within(within(updateItems[1]).getByRole("list")).getByText("週別支出推移が対象"),
    ).toBeInTheDocument();
  });

  test("renders releases in publishedAt descending order", () => {
    render(
      <ProductUpdateList
        productUpdates={[
          {
            id: "older",
            title: "古い更新",
            summary: "古い概要",
            version: "2026.06.01-400",
            publishedAt: "2026-06-01",
          },
          ...sampleUpdates,
          {
            id: "newest",
            title: "新しい更新",
            summary: "新しい概要",
            version: "2026.08.01-500",
            publishedAt: "2026-08-01",
          },
        ]}
      />,
    );

    expect(releaseHeadings()).toEqual([
      "2026年8月1日",
      "2026年7月11日",
      "2026年7月11日",
      "2026年6月1日",
    ]);
    const releases = screen.getAllByRole("article");
    expect(releases.map((release) => updateHeadings(release))).toEqual([
      ["新しい更新"],
      ["X 機能を追加"],
      ["Y 改善"],
      ["古い更新"],
    ]);
  });

  test("keeps the original order for releases and updates on the same publishedAt", () => {
    render(
      <ProductUpdateList
        // バージョンの昇順で渡し、バージョン順の並べ替えではなく記載順を保つことを確かめる
        productUpdates={[
          sampleUpdates[1],
          sampleUpdates[0],
          {
            id: "new-def",
            title: "Z 修正",
            summary: "Z を直しました。",
            version: "2026.07.11-462",
            publishedAt: "2026-07-11",
          },
        ]}
      />,
    );

    const releases = screen.getAllByRole("article");
    expect(releases.map((release) => within(release).getByText(/^Version /).textContent)).toEqual([
      "Version 2026.07.11-458",
      "Version 2026.07.11-462",
    ]);
    expect(releases.map((release) => updateHeadings(release))).toEqual([
      ["Y 改善"],
      ["X 機能を追加", "Z 修正"],
    ]);
  });
});
