import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { collectEmotionDeclarations } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import {
  InvitationAcceptBrand,
  InvitationAcceptHeader,
  InvitationAccountSwitchAction,
} from "./GroupInvitationAcceptSections";

describe("InvitationAcceptBrand", () => {
  it("招待受諾画面共通の幅と中央寄せでロゴを表示する", () => {
    renderWithProviders(<InvitationAcceptBrand />);

    const logo = screen.getByRole("img", { name: "Suzumemo スズメモ" });
    expect(logo).toHaveAttribute("src", "/suzumemo-logo-lockup.svg");
    const declarations = collectEmotionDeclarations(logo);
    expect(declarations).toMatch(/width:\s*min\(220px, 72vw\)/);
    expect(declarations).toMatch(/margin-left:\s*auto/);
    expect(declarations).toMatch(/margin-right:\s*auto/);
  });
});

describe("InvitationAcceptHeader", () => {
  it("利用側が渡した既定の見出しと説明を表示する", () => {
    renderWithProviders(
      <InvitationAcceptHeader
        defaultDescription="既定の説明です。"
        defaultHeading="既定の見出し"
        needsAccountSwitch={false}
        needsProfileDetails={false}
        profileDetailsDescription="名前入力の説明です。"
      />,
    );

    expect(screen.getByRole("heading", { name: "既定の見出し" })).toBeInTheDocument();
    expect(screen.getByText("既定の説明です。")).toBeInTheDocument();
  });

  it("アカウント切り替えが必要なときは共通の案内を表示する", () => {
    renderWithProviders(
      <InvitationAcceptHeader
        defaultDescription="既定の説明です。"
        defaultHeading="既定の見出し"
        needsAccountSwitch
        needsProfileDetails={false}
        profileDetailsDescription="名前入力の説明です。"
      />,
    );

    expect(screen.getByRole("heading", { name: "招待先のアカウントで続ける" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "招待先のアカウントで続けるには、現在のアカウントからサインアウトしてください。",
      ),
    ).toBeInTheDocument();
  });

  it("名前入力とtoken欠損の説明は利用側の文言を使い分ける", () => {
    const { unmount } = renderWithProviders(
      <InvitationAcceptHeader
        defaultDescription="既定の説明です。"
        defaultHeading="既定の見出し"
        needsAccountSwitch={false}
        needsProfileDetails
        profileDetailsDescription="この画面用の名前入力の説明です。"
      />,
    );

    expect(screen.getByRole("heading", { name: "招待を完了する" })).toBeInTheDocument();
    expect(screen.getByText("この画面用の名前入力の説明です。")).toBeInTheDocument();
    unmount();

    renderWithProviders(
      <InvitationAcceptHeader
        defaultDescription="既定の説明です。"
        defaultHeading="既定の見出し"
        missingToken
        missingTokenDescription="この画面用のtoken欠損の説明です。"
        needsAccountSwitch={false}
        needsProfileDetails={false}
        profileDetailsDescription="名前入力の説明です。"
      />,
    );

    expect(screen.getByRole("heading", { name: "既定の見出し" })).toBeInTheDocument();
    expect(screen.getByText("この画面用のtoken欠損の説明です。")).toBeInTheDocument();
  });
});

describe("InvitationAccountSwitchAction", () => {
  it("form layoutでもアカウント切り替え操作を実行できる", async () => {
    const onAccountSwitch = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <InvitationAccountSwitchAction
        isCompletingInvitation={false}
        layout="form"
        onAccountSwitch={onAccountSwitch}
      />,
    );

    await user.click(screen.getByRole("button", { name: "アカウントを切り替える" }));
    expect(onAccountSwitch).toHaveBeenCalledOnce();
  });

  it("centered layoutでも同じ名前で表示し、処理中は無効にする", () => {
    renderWithProviders(
      <InvitationAccountSwitchAction
        isCompletingInvitation
        layout="centered"
        onAccountSwitch={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "アカウントを切り替える" })).toBeDisabled();
  });
});
