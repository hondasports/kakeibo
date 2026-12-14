import type { ReactNode } from "react";
import { ThemeProvider } from "@mui/material";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { renderWithProviders } from "../../../test/render";
import { theme } from "../../../theme";
import { FirstEntryForm } from "./FirstEntryForm";

const { createExpenseEntriesMock } = vi.hoisted(() => ({
  createExpenseEntriesMock: vi.fn(),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    expenseEntries: {
      mutations: { createExpenseEntries: "expenseEntries.mutations.createExpenseEntries" },
    },
  },
}));

vi.mock("convex/react", () => ({
  useMutation: (ref: string) =>
    ref === "expenseEntries.mutations.createExpenseEntries" ? createExpenseEntriesMock : vi.fn(),
}));

const categories = [
  { _id: "cat-food" as Id<"categories">, name: "食費", color: "#8B5E3C" },
  { _id: "cat-daily" as Id<"categories">, name: "日用品", color: "#A6B28B" },
];

const dateOptions = [
  { isoDate: "2026-12-07", label: "12/7（月）" },
  { isoDate: "2026-12-08", label: "12/8（火）今日" },
];

function renderForm(overrides: Partial<Parameters<typeof FirstEntryForm>[0]> = {}) {
  const onSaved = vi.fn();
  const onEditStart = vi.fn();
  renderWithProviders(
    <MemoryRouter>
      <FirstEntryForm
        categories={categories}
        dateOptions={dateOptions}
        defaultDate="2026-12-08"
        onEditStart={onEditStart}
        onSaved={onSaved}
        {...overrides}
      />
    </MemoryRouter>,
  );
  return { onSaved, onEditStart };
}

describe("FirstEntryForm", () => {
  beforeEach(() => {
    createExpenseEntriesMock.mockReset();
    createExpenseEntriesMock.mockResolvedValue(["entry-1"]);
  });

  it("金額と種類だけで保存でき、項目名は種類の名前、日付は今日になる", async () => {
    const user = userEvent.setup();
    const { onSaved } = renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).toHaveBeenCalledTimes(1);
    expect(createExpenseEntriesMock).toHaveBeenCalledWith({
      date: "2026-12-08",
      shopName: undefined,
      items: [{ categoryId: "cat-food", amountYen: 1280, title: "食費" }],
    });
    expect(onSaved).toHaveBeenCalledWith({ date: "2026-12-08", amountYen: 1280 });
  });

  it("種類は先頭のカテゴリを選んだ状態で始まり、押したカテゴリに切り替わる", async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByRole("button", { name: "食費", pressed: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "日用品" }));
    expect(screen.getByRole("button", { name: "日用品", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "食費", pressed: false })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "500");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ categoryId: "cat-daily", amountYen: 500, title: "日用品" }],
      }),
    );
  });

  it("お店と日付を入れると、お店を項目名と店舗名にし、選んだ日付で保存する", async () => {
    const user = userEvent.setup();
    const { onSaved } = renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "420");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), " まいばすけっと ");
    await user.selectOptions(screen.getByRole("combobox", { name: "日付" }), "12/7（月）");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).toHaveBeenCalledWith({
      date: "2026-12-07",
      shopName: "まいばすけっと",
      items: [{ categoryId: "cat-food", amountYen: 420, title: "まいばすけっと" }],
    });
    expect(onSaved).toHaveBeenCalledWith({ date: "2026-12-07", amountYen: 420 });
  });

  it.each([
    ["", "金額は必須です"],
    ["0", "金額は 1 円以上です"],
    ["12.5", "金額は数字のみで入力してください"],
  ])("金額が「%s」なら保存せず、金額欄にエラーを出す", async (amount, message) => {
    const user = userEvent.setup();
    const { onSaved } = renderForm();

    if (amount) await user.type(screen.getByRole("textbox", { name: "金額" }), amount);
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveAccessibleDescription(message);
  });

  it("保存に失敗したら入力内容を残したままエラーを出し、もう一度保存できる", async () => {
    const user = userEvent.setup();
    createExpenseEntriesMock.mockRejectedValueOnce(new Error("network"));
    const { onSaved } = renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "日用品" }));
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "薬局");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("保存できませんでした");
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("1280");
    expect(screen.getByRole("button", { name: "日用品", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("薬局");

    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(createExpenseEntriesMock).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledWith({ date: "2026-12-08", amountYen: 1280 });
  });

  it("保存に成功したら金額とお店を空に戻し、種類と日付は残す", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "日用品" }));
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "薬局");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(
      await screen.findByText("12/8（火）今日 に 1,280円 を記録しました。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "日用品", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/8（火）今日");
  });

  it("金額を入力し始めたら onEditStart を呼び、保存完了の案内を消す", async () => {
    const user = userEvent.setup();
    const { onEditStart } = renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText(/を記録しました。/)).toBeInTheDocument();
    onEditStart.mockClear();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "3");

    expect(onEditStart).toHaveBeenCalled();
    expect(screen.queryByText(/を記録しました。/)).not.toBeInTheDocument();
  });

  it("選んでいた種類が一覧から消えたら、先頭の種類を選んだ表示にし、その種類で保存する", async () => {
    const user = userEvent.setup();
    const props = {
      dateOptions,
      defaultDate: "2026-12-08",
      onEditStart: vi.fn(),
      onSaved: vi.fn(),
    };
    // 同じ Provider のまま描き直し、フォームの状態（選んだ種類）を保つ
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const { rerender } = render(<FirstEntryForm categories={categories} {...props} />, {
      wrapper,
    });
    await user.click(screen.getByRole("button", { name: "日用品" }));
    expect(screen.getByRole("button", { name: "日用品", pressed: true })).toBeInTheDocument();

    // 日用品が無効化され、購読しているカテゴリ一覧から消えた
    rerender(<FirstEntryForm categories={[categories[0]]} {...props} />);

    expect(screen.getByRole("button", { name: "食費", pressed: true })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "金額" }), "300");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ categoryId: "cat-food", amountYen: 300, title: "食費" }],
      }),
    );
  });

  it("カテゴリが無いときは保存できず、カテゴリ設定への案内を出す", () => {
    renderForm({ categories: [] });

    expect(screen.getByRole("button", { name: "保存する" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "カテゴリを設定する" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("日付を選んでいない状態で defaultDate が変わると、表示と保存日付が新しい今日に追従する", async () => {
    const user = userEvent.setup();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const nextDateOptions = [
      ...dateOptions.map((o) =>
        o.isoDate === "2026-12-08" ? { isoDate: "2026-12-08", label: "12/8（火）" } : o,
      ),
      { isoDate: "2026-12-09", label: "12/9（水）今日" },
    ];
    const props = {
      categories,
      onEditStart: vi.fn(),
      onSaved: vi.fn(),
    };

    const { rerender } = render(
      <FirstEntryForm dateOptions={dateOptions} defaultDate="2026-12-08" {...props} />,
      { wrapper },
    );
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/8（火）今日");

    rerender(<FirstEntryForm dateOptions={nextDateOptions} defaultDate="2026-12-09" {...props} />);
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/9（水）今日");

    await user.type(screen.getByRole("textbox", { name: "金額" }), "600");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-12-09" }),
    );
  });

  it("ユーザーが明示的に選んだ日付は defaultDate が変わっても保持され、未選択で送信時に今日がずれていれば同期を促して送信しない", async () => {
    const user = userEvent.setup();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const nextDateOptions = [
      ...dateOptions.map((o) =>
        o.isoDate === "2026-12-08" ? { isoDate: "2026-12-08", label: "12/8（火）" } : o,
      ),
      { isoDate: "2026-12-09", label: "12/9（水）今日" },
    ];
    const props = {
      categories,
      onEditStart: vi.fn(),
      onSaved: vi.fn(),
    };

    const { rerender, unmount } = render(
      <FirstEntryForm dateOptions={dateOptions} defaultDate="2026-12-08" {...props} />,
      { wrapper },
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "日付" }), "12/7（月）");

    rerender(<FirstEntryForm dateOptions={nextDateOptions} defaultDate="2026-12-09" {...props} />);
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/7（月）");

    await user.type(screen.getByRole("textbox", { name: "金額" }), "450");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-12-07" }),
    );

    unmount();
    createExpenseEntriesMock.mockClear();

    const onDateSyncNeeded = vi.fn();
    renderForm({ onDateSyncNeeded, resolveDefaultDate: () => "2026-12-09" });
    await user.type(screen.getByRole("textbox", { name: "金額" }), "700");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
    expect(onDateSyncNeeded).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/日付が切り替わりました/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("700");
  });

  it("保存中は金額・種類・お店・日付の入力欄を無効にし、保存完了後にリセットする", async () => {
    let resolveSave: ((value: string[]) => void) | undefined;
    createExpenseEntriesMock.mockImplementationOnce(
      () =>
        new Promise<string[]>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "店舗A");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(screen.getByRole("button", { name: "保存しています" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "金額" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "食費" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "日用品" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "日付" })).toBeDisabled();

    resolveSave?.(["entry-1"]);

    expect(await screen.findByText(/を記録しました。/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "金額" })).toBeEnabled();
  });

  it("保存失敗後に入力欄を編集すると失敗表示が消え、再送時は保存中表示になる", async () => {
    const user = userEvent.setup();
    createExpenseEntriesMock.mockRejectedValueOnce(new Error("network"));
    renderForm();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("保存できませんでした");

    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "薬局");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    let resolveRetry: ((value: string[]) => void) | undefined;
    createExpenseEntriesMock.mockImplementationOnce(
      () =>
        new Promise<string[]>((resolve) => {
          resolveRetry = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(screen.getByRole("button", { name: "保存しています" })).toBeDisabled();
    resolveRetry?.(["entry-2"]);
    expect(await screen.findByText(/を記録しました。/)).toBeInTheDocument();
  });

  it("選んだ日付が週の切り替えで候補から消えたときは金額・お店を残し、選び直すまで保存しない", async () => {
    const user = userEvent.setup();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const props = {
      categories,
      onEditStart: vi.fn(),
      onSaved: vi.fn(),
    };

    const { rerender } = render(
      <FirstEntryForm dateOptions={dateOptions} defaultDate="2026-12-08" {...props} />,
      { wrapper },
    );
    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "スーパー");
    await user.selectOptions(screen.getByRole("combobox", { name: "日付" }), "12/7（月）");

    rerender(
      <FirstEntryForm
        dateOptions={[{ isoDate: "2026-12-14", label: "12/14（月）今日" }]}
        defaultDate="2026-12-14"
        {...props}
      />,
    );

    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("1280");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("スーパー");
    const dateSelect = screen.getByRole("combobox", { name: "日付" });
    expect(dateSelect).not.toHaveDisplayValue("12/14（月）今日");
    expect(dateSelect).toHaveAccessibleDescription(/日付を選び直してください/);
    const submitButton = screen.getByRole("button", { name: "保存する" });
    expect(submitButton).toBeDisabled();
    fireEvent.submit(submitButton.closest("form")!);
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();

    await user.selectOptions(dateSelect, "12/14（月）今日");
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);
    expect(createExpenseEntriesMock).toHaveBeenCalledWith({
      date: "2026-12-14",
      shopName: "スーパー",
      items: [{ categoryId: "cat-food", amountYen: 1280, title: "スーパー" }],
    });
  });

  it("defaultDate が候補に含まれない週更新待ちの間は入力を残したまま保存できず、理由を表示する", async () => {
    const user = userEvent.setup();
    renderForm({
      dateOptions,
      defaultDate: "2026-12-14",
      resolveDefaultDate: () => "2026-12-14",
    });

    await user.type(screen.getByRole("textbox", { name: "金額" }), "980");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "パン屋");

    const dateSelect = screen.getByRole("combobox", { name: "日付" });
    expect(dateSelect).not.toHaveDisplayValue("12/7（月）");
    expect(screen.getByText(/今週の日付を更新しています/)).toBeInTheDocument();
    const submitButton = screen.getByRole("button", { name: "保存する" });
    expect(submitButton).toBeDisabled();
    fireEvent.submit(submitButton.closest("form")!);
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("980");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("パン屋");
  });
});
