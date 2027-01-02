import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { apiMockWith } from "../../../test/apiMock";
import { renderWithProviders } from "../../../test/render";
import { ExportPage } from "./ExportPage";
import { createConvexClientError } from "../../../test/convexClientError";

const queryMock = vi.fn();
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: queryMock }),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: apiMockWith({
    "dataExport.listExportEntries": "list-export-entries",
  }),
}));

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => useReducedMotionMock() };
});

const sampleRow = {
  date: "2026-01-10",
  kind: "expense",
  title: "スーパー",
  categoryName: "食費",
  amountYen: 1234,
  memo: "",
};

function renderPage() {
  return renderWithProviders(
    <MemoryRouter>
      <ExportPage />
    </MemoryRouter>,
  );
}

function setRange(start: string, end: string) {
  fireEvent.change(screen.getByLabelText("開始日"), { target: { value: start } });
  fireEvent.change(screen.getByLabelText("終了日"), { target: { value: end } });
}

async function selectEntryType(user: ReturnType<typeof userEvent.setup>, optionName: string) {
  await user.selectOptions(screen.getByRole("combobox", { name: "対象データ" }), optionName);
}

describe("ExportPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useReducedMotionMock.mockReturnValue(false);
    // jsdom は createObjectURL を持たないため差し替える。download自体はE2Eで検証する。
    URL.createObjectURL = vi.fn().mockReturnValue("blob:mock");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    queryMock.mockResolvedValue({ groupId: "g1", rows: [sampleRow], truncated: false });
  });

  it("期間・対象データ・書き出しを上から1本の流れで示す", () => {
    renderPage();

    const rangeSection = screen.getByRole("region", { name: "1. 期間を指定する" });
    const targetSection = screen.getByRole("region", { name: "2. 対象データを選ぶ" });
    const actionSection = screen.getByRole("region", { name: "3. CSVを書き出す" });

    expect(within(rangeSection).getByLabelText("開始日")).toBeInTheDocument();
    expect(within(rangeSection).getByLabelText("終了日")).toBeInTheDocument();
    expect(within(targetSection).getByRole("combobox", { name: "対象データ" })).toBeInTheDocument();
    expect(
      within(actionSection).getByRole("button", { name: "CSVをダウンロード" }),
    ).toBeInTheDocument();
    expect(within(actionSection).getByRole("link", { name: "設定へ戻る" })).toBeInTheDocument();

    expect(
      rangeSection.compareDocumentPosition(targetSection) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      targetSection.compareDocumentPosition(actionSection) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("キーボードだけで入力・選択・書き出し・設定へ戻るに到達できる", async () => {
    const user = userEvent.setup();
    renderPage();

    screen.getByLabelText("開始日").focus();
    expect(screen.getByLabelText("開始日")).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("終了日")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("combobox", { name: "対象データ" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "CSVをダウンロード" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "設定へ戻る" })).toHaveFocus();
  });

  it("書き出し中は進捗バーと文言をstatusで示す", async () => {
    queryMock.mockImplementation(() => new Promise(() => {}));
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "書き出し中です。完了までお待ちください。",
    );
    expect(screen.getByRole("progressbar", { name: "書き出し中" })).toBeInTheDocument();
  });

  it("prefers-reduced-motion では書き出し中の進捗バーを出さず静的な文言にする", async () => {
    useReducedMotionMock.mockReturnValue(true);
    queryMock.mockImplementation(() => new Promise(() => {}));
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "書き出し中です。完了までお待ちください。",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("初期描画から同じstatusライブリージョンを保ち、書き出し中と0件完了の文言を更新する", async () => {
    let resolveQuery!: (value: unknown) => void;
    queryMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        }),
    );
    const user = userEvent.setup();
    renderPage();
    const initialStatus = screen.getByRole("status");
    expect(initialStatus).toBeEmptyDOMElement();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    const exportingStatus = screen.getByRole("status");
    expect(exportingStatus).toBe(initialStatus);
    expect(exportingStatus).toHaveTextContent("書き出し中です。完了までお待ちください。");
    expect(screen.getByRole("progressbar", { name: "書き出し中" })).toBeInTheDocument();
    expect(within(exportingStatus).queryByRole("progressbar")).not.toBeInTheDocument();

    resolveQuery({ groupId: "g1", rows: [], truncated: false });

    expect(await screen.findByText("指定期間の明細はありませんでした")).toBeInTheDocument();
    const doneStatus = screen.getByRole("status");
    expect(doneStatus).toBe(initialStatus);
    expect(doneStatus).toHaveTextContent("指定期間の明細はありませんでした");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["2026-05-31T14:59:59.999Z", "2026-05-01", "2026-05-31"],
    ["2026-05-31T15:00:00.000Z", "2026-06-01", "2026-06-30"],
  ])("JSTの月境界 %s から初期期間を決める", (now, start, end) => {
    vi.stubEnv("TZ", "UTC");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(now));
      expect(new Date().getTimezoneOffset()).toBe(0);
      renderPage();
      expect(screen.getByLabelText("開始日")).toHaveValue(start);
      expect(screen.getByLabelText("終了日")).toHaveValue(end);
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });

  it("種別・期間がクエリ引数に反映され、件数とファイル名を表示する", async () => {
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");
    await selectEntryType(user, "支出のみ");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "1件をsuzumemo-export-20260105-20260120.csvとして保存しました",
    );
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(queryMock).toHaveBeenCalledWith("list-export-entries", {
      startDate: "2026-01-05",
      endDate: "2026-01-20",
      entryType: "expense",
      expectedGroupId: undefined,
    });
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it("月をまたぐ期間は月ごとに分割し、2回目以降に1回目のgroupIdを渡す", async () => {
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-15", "2026-03-10");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    // 3件（1か月ごとに1件の行）で完了するまで待つ
    expect(await screen.findByRole("status")).toHaveTextContent(
      "3件をsuzumemo-export-20260115-20260310.csvとして保存しました",
    );
    expect(queryMock).toHaveBeenCalledTimes(3);
    // entryType は「支出と収入」（all）なら undefined になる
    expect(queryMock).toHaveBeenNthCalledWith(1, "list-export-entries", {
      startDate: "2026-01-15",
      endDate: "2026-01-31",
      entryType: undefined,
      expectedGroupId: undefined,
    });
    expect(queryMock).toHaveBeenNthCalledWith(2, "list-export-entries", {
      startDate: "2026-02-01",
      endDate: "2026-02-28",
      entryType: undefined,
      expectedGroupId: "g1",
    });
    expect(queryMock).toHaveBeenNthCalledWith(3, "list-export-entries", {
      startDate: "2026-03-01",
      endDate: "2026-03-10",
      entryType: undefined,
      expectedGroupId: "g1",
    });
  });

  it("明細が0件ならその旨を表示し、ダウンロードしない", async () => {
    queryMock.mockResolvedValue({ groupId: "g1", rows: [], truncated: false });
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("status")).toHaveTextContent("指定期間の明細はありませんでした");
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("上限超過（truncated）なら月を示したエラーを表示する", async () => {
    queryMock.mockResolvedValue({ groupId: "g1", rows: [], truncated: true });
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "2026-01 の明細が1か月あたりの上限を超えています。期間を短くして再度お試しください",
    );
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("サーバーが理由を返した失敗では、その理由だけを表示する", async () => {
    queryMock.mockRejectedValue(
      createConvexClientError("書き出し中に利用グループが変更されました"),
    );
    const user = userEvent.setup();
    renderPage();
    const initialStatus = screen.getByRole("status");
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(
      within(await screen.findByRole("alert")).getByText(
        "書き出し中に利用グループが変更されました",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toBe(initialStatus);
    expect(within(initialStatus).queryByRole("alert")).not.toBeInTheDocument();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("サーバーの理由が無い失敗では既定文言を表示する", async () => {
    queryMock.mockRejectedValue(new Error("network failed"));
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-05", "2026-01-20");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("データの書き出しに失敗しました");
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("2回目の取得だけ失敗してもダウンロードしない", async () => {
    queryMock
      .mockResolvedValueOnce({ groupId: "g1", rows: [sampleRow], truncated: false })
      .mockRejectedValueOnce(createConvexClientError("2回目だけ失敗"));
    const user = userEvent.setup();
    renderPage();
    setRange("2026-01-15", "2026-03-10");

    await user.click(screen.getByRole("button", { name: "CSVをダウンロード" }));

    expect(within(await screen.findByRole("alert")).getByText("2回目だけ失敗")).toBeInTheDocument();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("開始日が終了日より後なら実行できない", () => {
    renderPage();
    setRange("2026-02-10", "2026-02-01");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "開始日は終了日以前の日付を指定してください",
    );
    // disabled のためクリック自体が発生しない（userEvent も拒否する）。
    // disabled であることと、クエリが発行されないことを確認する。
    expect(screen.getByRole("button", { name: "CSVをダウンロード" })).toBeDisabled();
    expect(queryMock).not.toHaveBeenCalled();
  });
});
