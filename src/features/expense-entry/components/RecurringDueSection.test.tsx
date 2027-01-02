import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { MemoryRouter } from "react-router-dom";
import { apiMockWith } from "../../../test/apiMock";
import { expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { RecurringDueSection } from "./RecurringDueSection";
import { createConvexClientError } from "../../../test/convexClientError";

const useQueryMock = vi.fn();
const registerMock = vi.fn();
vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useMutation: (endpoint: unknown) => (endpoint === "register-from-rule" ? registerMock : vi.fn()),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: apiMockWith({
    "recurringRules.index.listRecurringRules": "list-rules",
    "recurringRules.index.registerFromRecurringRule": "register-from-rule",
  }),
}));

function makeRule(
  fields: Omit<Partial<Doc<"recurringEntryRules">>, "_id"> & { _id: string },
): Doc<"recurringEntryRules"> {
  return {
    _creationTime: 1,
    groupId: "g1" as Doc<"recurringEntryRules">["groupId"],
    kind: "expense",
    title: "家賃",
    amountYen: 80000,
    frequency: "monthly",
    dayOfMonth: 1,
    active: true,
    createdAt: 1,
    updatedAt: 1,
    ...fields,
  } as Doc<"recurringEntryRules">;
}

// 固定時計: 2026-06-04 12:00 JST（木曜日）。today = "2026-06-04"
const FIXED_NOW = new Date("2026-06-04T03:00:00Z");

// monthly 1日・active・未登録 → 発生日 2026-06-01 で期日到来
const dueMonthly = makeRule({ _id: "rule-due-monthly", title: "家賃", amountYen: 80000 });
// weekly 木曜(4)・active・未登録 → 発生日 2026-06-04（当日）で期日到来
const dueWeekly = makeRule({
  _id: "rule-due-weekly",
  title: "週次の仕入れ",
  amountYen: 1234,
  frequency: "weekly",
  dayOfWeek: 4,
  dayOfMonth: undefined,
});
// 同じ発生日を登録済み → 期日ではない
const alreadyRegistered = makeRule({
  _id: "rule-registered",
  title: "登録済みの定義",
  registeredForDates: ["2026-06-01"],
});
// 停止中 → 期日ではない
const inactive = makeRule({ _id: "rule-inactive", title: "停止中の定義", active: false });

let rules: unknown;
function renderSection() {
  useQueryMock.mockImplementation((endpoint: unknown) =>
    endpoint === "list-rules" ? rules : undefined,
  );
  return renderWithProviders(
    <MemoryRouter>
      <RecurringDueSection />
    </MemoryRouter>,
  );
}

describe("RecurringDueSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registerMock.mockResolvedValue({ registered: true, date: "2026-06-01" });
    rules = [dueMonthly];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("読込中は何も表示しない", () => {
    rules = undefined;
    const { container } = renderSection();
    expect(container).toBeEmptyDOMElement();
  });

  it("期日の来た定義だけを生活の言葉と読みやすい日付で表示する", () => {
    rules = [dueMonthly, dueWeekly, alreadyRegistered, inactive];
    renderSection();

    expect(screen.getByRole("heading", { name: "いつもの支出・収入" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "設定で変える" })).toHaveAttribute("href", "/settings");
    expect(
      screen.getByText("期日が来た分を、その日付の支出・収入として記録します。"),
    ).toBeInTheDocument();
    expect(screen.getByText("支出・家賃・80,000円")).toBeInTheDocument();
    expect(screen.getByText("支出・週次の仕入れ・1,234円")).toBeInTheDocument();
    expect(screen.getByText("毎月1日")).toBeInTheDocument();
    expect(screen.getByText("毎週木曜日")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "6/1分を記録" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "6/4分を記録" })).toBeInTheDocument();
    // 登録済み・停止中は出さない
    expect(screen.queryByText(/登録済みの定義/)).not.toBeInTheDocument();
    expect(screen.queryByText(/停止中の定義/)).not.toBeInTheDocument();
  });

  it("記録ボタンはfocus-visibleの輪郭を持つ", () => {
    renderSection();

    expectFocusVisibleOutline(screen.getByRole("button", { name: "6/1分を記録" }));
  });

  it("記録ボタンでruleIdをmutationへ渡し、記録日付のメッセージを表示する", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("button", { name: "6/1分を記録" }));

    expect(registerMock).toHaveBeenCalledWith({ ruleId: "rule-due-monthly" });
    expect(await screen.findByText("支出「家賃」を6/1に記録しました")).toBeInTheDocument();
  });

  it("記録済みだったときはその旨を表示する", async () => {
    registerMock.mockResolvedValue({ registered: false, reason: "already_registered" });
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("button", { name: "6/1分を記録" }));

    expect(await screen.findByText("この分はすでに記録済みです")).toBeInTheDocument();
  });

  it("サーバーが理由を返した失敗では、その理由だけを表示する", async () => {
    registerMock.mockRejectedValue(createConvexClientError("支出にはカテゴリが必要です"));
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("button", { name: "6/1分を記録" }));

    expect(await screen.findByText("支出にはカテゴリが必要です")).toBeInTheDocument();
  });

  it("Error以外の失敗では既定文言を表示する", async () => {
    registerMock.mockRejectedValue("plain failure");
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("button", { name: "6/1分を記録" }));

    expect(await screen.findByText("記録に失敗しました")).toBeInTheDocument();
  });
});
