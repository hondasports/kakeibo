import "./ExpenseEntryFormTestMocks";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { useJapanToday } from "../../week";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import { categories } from "./ExpenseEntryFormTestMocks";

function LiveTodayExpenseEntryForm({ onDateChange }: { onDateChange?: (date: string) => void }) {
  const todayDate = useJapanToday();
  return (
    <ExpenseEntryForm
      categories={categories}
      todayDate={todayDate}
      weekEndDate="2026-11-22"
      weekStartDate="2026-11-16"
      onDateChange={onDateChange}
    />
  );
}

function expectSelectedDate(dateName: RegExp) {
  const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
  expect(dayOptions.getByRole("option", { selected: true })).toHaveAccessibleName(dateName);
}

function advanceJapanTimeToNextDay() {
  act(() => {
    vi.advanceTimersByTime(12 * 60 * 60 * 1000);
  });
}

describe("ExpenseEntryForm 日付の0時またぎ", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("週内の初期日付を受け取ると、その日付を選んだ状態で開く", () => {
    renderWithProviders(
      <ExpenseEntryForm
        categories={categories}
        initialEntryDate="2026-11-17"
        todayDate="2026-11-18"
        weekEndDate="2026-11-22"
        weekStartDate="2026-11-16"
      />,
    );

    expectSelectedDate(/11\/17/);
  });

  it("日付を選んでいない間は、JSTの今日が同じ週内で変わると入力日も追従する", () => {
    // JST 2026-11-18（水）12:00。週は 11/16(月)〜11/22(日)
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T03:00:00Z"));
    const onDateChange = vi.fn();
    renderWithProviders(<LiveTodayExpenseEntryForm onDateChange={onDateChange} />);
    expectSelectedDate(/11\/18/);
    expect(onDateChange).toHaveBeenLastCalledWith("2026-11-18");

    // JST 2026-11-19（木）00:00
    advanceJapanTimeToNextDay();

    expectSelectedDate(/11\/19/);
    expect(onDateChange).toHaveBeenLastCalledWith("2026-11-19");
  });

  it("新しい今日が表示中の週に含まれないときは入力日を変えない", () => {
    // JST 2026-11-22（日）12:00。0時をまたぐと週外の 11/23 になる
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T03:00:00Z"));
    const onDateChange = vi.fn();
    renderWithProviders(<LiveTodayExpenseEntryForm onDateChange={onDateChange} />);
    expectSelectedDate(/11\/22/);

    advanceJapanTimeToNextDay();

    expectSelectedDate(/11\/22/);
    expect(onDateChange).toHaveBeenLastCalledWith("2026-11-22");
  });

  it("利用者が日付を選んだ後は、今日が変わっても選んだ日付を保つ", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T03:00:00Z"));
    renderWithProviders(<LiveTodayExpenseEntryForm />);
    const dayOptions = within(screen.getByRole("listbox", { name: "週内の日付候補" }));
    fireEvent.click(dayOptions.getByRole("option", { name: /11\/20/ }));
    expectSelectedDate(/11\/20/);

    advanceJapanTimeToNextDay();

    expectSelectedDate(/11\/20/);
  });
});
