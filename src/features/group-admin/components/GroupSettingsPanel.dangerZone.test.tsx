import { act, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import "./GroupSettingsPanelTestMocks";
import { renderWithProviders } from "../../../test/render";
import { GroupDangerZone } from "./dangerZone/GroupDangerZone";
import { GroupSettingsPanel } from "./GroupSettingsPanel";
import {
  cancelPendingGroupInvitationMock,
  changeMemberRoleMock,
  deleteGroupMock,
  navigateMock,
  removeMemberMock,
  transferGroupOwnershipMock,
  useQueryMock,
} from "./GroupSettingsPanelTestMocks";
import { createConvexClientError } from "../../../test/convexClientError";

const GROUP_SWITCHED_MESSAGE =
  "確認中にグループが切り替わったため、削除を中止しました。削除する場合は、対象のグループを確認してからもう一度操作してください。";
const DELETE_DIALOG_TITLE = "グループを削除しますか？";

/**
 * active group を後から切り替えられる描画を作る。null は、利用中のグループが無い状態。
 * 再描画は親の state 更新で行い、rerender（Provider が外れて全体が再マウントされる）は使わない。
 */
function renderDangerZoneWithGroupSwitch() {
  const defaultQuery = useQueryMock.getMockImplementation();
  let activeGroupId: string | null = "group-001";
  let activeRole: "owner" | "member" = "owner";
  const returnedGroupIds: unknown[] = [];
  useQueryMock.mockImplementation((reference: string, args?: unknown) => {
    const result = defaultQuery?.(reference, args);
    if (typeof reference === "string" && reference.includes("groups.queries.getMyGroup")) {
      returnedGroupIds.push(activeGroupId);
      if (activeGroupId === null) return null;
      return { ...(result as object), _id: activeGroupId, role: activeRole };
    }
    return result;
  });

  let requestHostRender: () => void = () => undefined;
  function Host() {
    const [, setTick] = useState(0);
    requestHostRender = () => setTick((tick) => tick + 1);
    return <GroupDangerZone />;
  }
  renderWithProviders(<Host />);

  return {
    switchGroupId(nextGroupId: string | null, role: "owner" | "member" = "owner") {
      activeGroupId = nextGroupId;
      activeRole = role;
      act(() => requestHostRender());
    },
    lastReturnedGroupId() {
      return returnedGroupIds[returnedGroupIds.length - 1];
    },
  };
}

describe("GroupSettingsPanel（危険操作）", () => {
  it("メンバーには招待管理と危険な操作セクションを表示しない", () => {
    useQueryMock.mockImplementation((reference: string) => {
      if (typeof reference === "string" && reference.includes("groups.queries.getMyGroup")) {
        return {
          _id: "group-001",
          name: "佐藤家",
          role: "member",
          createdAt: 1000,
        };
      }
      if (typeof reference === "string" && reference.includes("groups.queries.listMyGroups")) {
        return [{ _id: "group-001", name: "佐藤家", role: "member", isActive: true }];
      }
      if (typeof reference === "string" && reference.includes("groups.queries.getGroupMembers")) {
        return [
          {
            userId: "https://issuer.example|owner-clerk-id",
            role: "owner",
            displayName: "オーナー",
            email: "owner@example.com",
            createdAt: 1000,
          },
          {
            userId: "user-member",
            role: "member",
            displayName: "メンバー",
            email: "member@example.com",
            createdAt: 1000,
          },
        ];
      }
      return [];
    });

    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByRole("heading", { level: 3, name: "グループ情報" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "メンバー管理" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "招待管理" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 3, name: "管理操作ログ" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "危険な操作" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("グループ名")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "招待するメールアドレス" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("招待と削除はオーナーのみ操作できます。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /をグループから外す/ })).not.toBeInTheDocument();
  });
  it("メンバー削除前に確認ダイアログを表示し、確定後に mutation を呼ぶ", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupDangerZone />);

    await user.click(screen.getByRole("button", { name: "危険な操作" }));

    await user.click(screen.getByRole("button", { name: "メンバーをグループから外す" }));

    expect(
      screen.getByRole("heading", { name: "メンバーをグループから外しますか？" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Clerk アカウント自体は削除されず/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "グループから外す" }));

    await waitFor(() => {
      expect(removeMemberMock).toHaveBeenCalledWith({ targetUserId: "user-member" });
    });
  });
  it("ロール変更前に確認ダイアログを表示し、確定後に mutation を呼ぶ", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupSettingsPanel />);

    await user.click(
      within(screen.getByTestId("group-member-role-select-user-member")).getByRole("combobox"),
    );
    await user.click(await screen.findByRole("option", { name: "オーナー" }));

    expect(
      screen.getByRole("heading", { name: "メンバーのロールを変更しますか？" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/「メンバー」から「オーナー」/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ロールを変更する" }));

    await waitFor(() => {
      expect(changeMemberRoleMock).toHaveBeenCalledWith({
        targetUserId: "user-member",
        newRole: "owner",
      });
    });
  });
  it("グループ削除前に影響範囲と確認用グループ名入力を表示し、一致後に mutation を呼ぶ", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupDangerZone />);

    await user.click(screen.getByRole("button", { name: "危険な操作" }));

    await user.click(screen.getByTestId("delete-group-request-button"));

    expect(screen.getByRole("heading", { name: "グループを削除しますか？" })).toBeInTheDocument();
    expect(screen.getByText(/削除対象: 佐藤家/)).toBeInTheDocument();
    expect(screen.getByText(/所属メンバー: 2件/)).toBeInTheDocument();
    expect(screen.getByText(/支出\/収入データ: 3件/)).toBeInTheDocument();
    expect(screen.getByText(/取り込み元ドキュメント: 100件以上/)).toBeInTheDocument();
    expect(screen.getByText(/添付画像: 件数は削除処理中に確定します/)).toBeInTheDocument();
    expect(screen.getByText(/管理操作の監査ログ: 5件/)).toBeInTheDocument();
    expect(screen.getByText(/いつもの支出・収入: 0件/)).toBeInTheDocument();
    expect(screen.getByText(/実行後すぐに利用できなくなります/)).toBeInTheDocument();
    expect(screen.getByText(/users と Clerk アカウントは削除されません/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "削除を開始する" })).toBeDisabled();

    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));

    await waitFor(() => {
      expect(deleteGroupMock).toHaveBeenCalledWith({
        confirmationGroupName: "佐藤家",
        expectedGroupId: "group-001",
      });
      expect(navigateMock).toHaveBeenCalledWith("/group/delete/status/job-001", {
        flushSync: true,
        replace: true,
      });
    });
  });
  it("確認中に同名グループへ切り替わったら、ダイアログを閉じて削除を中止する", async () => {
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");

    dangerZone.switchGroupId("group-002");

    expect(dangerZone.lastReturnedGroupId()).toBe("group-002");
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    });
    expect(screen.getByText(GROUP_SWITCHED_MESSAGE)).toBeInTheDocument();
    expect(deleteGroupMock).not.toHaveBeenCalled();

    dangerZone.switchGroupId("group-001");

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    });
    expect(deleteGroupMock).not.toHaveBeenCalled();
  });
  it("中止後に開き直すと中止の理由は消え、新しいグループIDを削除対象として渡す", async () => {
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    dangerZone.switchGroupId("group-002");
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    });
    expect(screen.getByText(GROUP_SWITCHED_MESSAGE)).toBeInTheDocument();

    await user.click(screen.getByTestId("delete-group-request-button"));

    expect(screen.getByRole("heading", { name: DELETE_DIALOG_TITLE })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));

    await waitFor(() => {
      expect(deleteGroupMock).toHaveBeenCalledWith({
        confirmationGroupName: "佐藤家",
        expectedGroupId: "group-002",
      });
    });
  });
  it("削除の実行中にグループが切り替わっても、成功時は中止の理由を出さず状況画面へ進む", async () => {
    let resolveDelete: (jobId: string) => void = () => undefined;
    deleteGroupMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));
    await waitFor(() => {
      expect(deleteGroupMock).toHaveBeenCalledTimes(1);
    });

    dangerZone.switchGroupId("group-002");
    await act(async () => {
      resolveDelete("job-001");
    });

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith("/group/delete/status/job-001", {
        flushSync: true,
        replace: true,
      });
    });
    expect(deleteGroupMock).toHaveBeenCalledWith({
      confirmationGroupName: "佐藤家",
      expectedGroupId: "group-001",
    });
    expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
  });
  it("削除の実行中にグループが切り替わり、削除が失敗したらダイアログを閉じて中止の理由を出す", async () => {
    let rejectDelete: (error: Error) => void = () => undefined;
    deleteGroupMock.mockImplementation(
      () =>
        new Promise<string>((_resolve, reject) => {
          rejectDelete = reject;
        }),
    );
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));
    await waitFor(() => {
      expect(deleteGroupMock).toHaveBeenCalledTimes(1);
    });

    dangerZone.switchGroupId("group-002");
    await act(async () => {
      rejectDelete(new Error("削除処理に失敗しました"));
    });

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    });
    expect(screen.getByText(GROUP_SWITCHED_MESSAGE)).toBeInTheDocument();
    expect(navigateMock).not.toHaveBeenCalled();
  });
  it("確認中にメンバーとして所属するグループへ切り替わっても、中止の理由を表示し、閉じた後は再表示しない", async () => {
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");

    dangerZone.switchGroupId("group-002", "member");

    expect(screen.queryByTestId("danger-zone-section")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(GROUP_SWITCHED_MESSAGE);
    expect(deleteGroupMock).not.toHaveBeenCalled();

    // 欄の外をクリックしても、読む前に消えない。閉じる動きより長く待たないと、消える途中を「残っている」と誤判定する
    await user.click(document.body);
    await expect(
      waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument(), { timeout: 500 }),
    ).rejects.toThrow();

    await user.click(screen.getByRole("button", { name: "閉じる" }));
    await waitFor(() => {
      expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
    });

    dangerZone.switchGroupId("group-001");

    expect(screen.getByTestId("danger-zone-section")).toBeInTheDocument();
    expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
  });
  it("確認中に利用中のグループが無くなったら、削除せずに閉じ、別グループへの切り替わりとしては知らせない", async () => {
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    dangerZone.switchGroupId(null);
    expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();

    dangerZone.switchGroupId("group-001");

    expect(screen.getByTestId("danger-zone-section")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
    expect(deleteGroupMock).not.toHaveBeenCalled();
  });
  it("画面が切り替わりを知る前に確定してサーバーに拒否されたら、切り替わりが届いた時点で中止の理由だけを出す", async () => {
    const serverMessage = "削除対象のグループが変わりました。内容を再確認してください。";
    deleteGroupMock.mockRejectedValue(createConvexClientError(serverMessage));
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));
    expect(await screen.findByText(serverMessage)).toBeInTheDocument();

    dangerZone.switchGroupId("group-002");

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: DELETE_DIALOG_TITLE })).not.toBeInTheDocument();
    });
    expect(screen.getByText(GROUP_SWITCHED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(serverMessage)).not.toBeInTheDocument();
    expect(navigateMock).not.toHaveBeenCalled();
  });
  it("削除の実行中に利用中のグループが無くなっても、成功時は中止の理由を出さず状況画面へ進む", async () => {
    let resolveDelete: (jobId: string) => void = () => undefined;
    deleteGroupMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    const user = userEvent.setup();
    const dangerZone = renderDangerZoneWithGroupSwitch();

    await user.click(screen.getByRole("button", { name: "危険な操作" }));
    await user.click(screen.getByTestId("delete-group-request-button"));
    await user.type(screen.getByLabelText("確認用グループ名"), "佐藤家");
    await user.click(screen.getByRole("button", { name: "削除を開始する" }));
    dangerZone.switchGroupId(null);
    await act(async () => {
      resolveDelete("job-001");
    });
    dangerZone.switchGroupId("group-002");

    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(GROUP_SWITCHED_MESSAGE)).not.toBeInTheDocument();
  });
  it("グループ削除previewの通信errorをdialog内に表示する", async () => {
    const defaultQuery = useQueryMock.getMockImplementation();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    useQueryMock.mockImplementation((reference: string, args?: unknown) => {
      if (reference.includes("groups.deletion.getGroupDeletionPreview") && args !== "skip") {
        throw new Error("network error");
      }
      return defaultQuery?.(reference, args);
    });
    try {
      const user = userEvent.setup();
      renderWithProviders(<GroupDangerZone />);
      await user.click(screen.getByRole("button", { name: "危険な操作" }));
      await user.click(screen.getByTestId("delete-group-request-button"));
      expect(
        screen.getByText(
          "削除対象の影響範囲を読み込めませんでした。戻ってからもう一度お試しください。",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "削除を開始する" })).toBeDisabled();
    } finally {
      consoleError.mockRestore();
    }
  });
  it("オーナー権限譲渡前に確認ダイアログを表示し、確定後に mutation を呼ぶ", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupDangerZone />);

    await user.click(screen.getByRole("button", { name: "危険な操作" }));

    await user.click(
      within(screen.getByTestId("ownership-transfer-target-select")).getByRole("combobox"),
    );
    await user.click(await screen.findByRole("option", { name: "メンバー" }));
    await user.click(screen.getByTestId("ownership-transfer-request-button"));

    expect(
      screen.getByRole("heading", { name: "オーナー権限を譲渡しますか？" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/現在のオーナー: ログイン 太郎/)).toBeInTheDocument();
    expect(screen.getByText(/譲渡先: メンバー/)).toBeInTheDocument();
    expect(screen.getByText(/譲渡後のあなたのロール: メンバー/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "オーナー権限を譲渡する" }));

    await waitFor(() => {
      expect(transferGroupOwnershipMock).toHaveBeenCalledWith({
        targetUserId: "user-member",
      });
    });
  });
  it("招待取り消し前に確認ダイアログを表示し、確定後に action を呼ぶ", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupSettingsPanel />);

    await user.click(screen.getByRole("button", { name: "pending@example.comへの招待を取り消す" }));

    expect(screen.getByRole("heading", { name: "招待を取り消しますか？" })).toBeInTheDocument();
    expect(screen.getByText(/招待リンクは無効になり/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "招待を取り消す" }));

    await waitFor(() => {
      expect(cancelPendingGroupInvitationMock).toHaveBeenCalledWith({
        invitationId: "invite-001",
      });
    });
  });
});
