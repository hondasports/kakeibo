import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { SERVICE_INVITATION_ERRORS } from "../../domain/systemAdmin/serviceInvitation";
import {
  listServiceInvitations,
  resendServiceInvitation,
  revokeServiceInvitation,
  sendServiceInvitation,
  type ClerkInvitationSnapshot,
  type ServiceInvitationFlowDeps,
} from "./serviceInvitationFlow";

const REDIRECT = "https://app.example.test/invitations/accept";
const URL_1 = "https://clerk.example/v1/tickets/accept?ticket=t1";

function invitation(overrides: Partial<ClerkInvitationSnapshot> = {}): ClerkInvitationSnapshot {
  return {
    id: "inv_1",
    emailAddress: "invitee@example.test",
    status: "pending",
    publicMetadata: { source: "system_admin" },
    createdAt: 1_000,
    expiresAt: 2_000,
    url: URL_1,
    ...overrides,
  };
}

function createDeps(overrides: Partial<ServiceInvitationFlowDeps> = {}) {
  const backend = {
    authorize: vi.fn().mockResolvedValue(null),
    prepareSend: vi
      .fn()
      .mockImplementation(async (args: { email: string; reason: string }) => args),
    prepareOperation: vi.fn().mockImplementation(async (args: { reason: string }) => args),
    assertDeliverable: vi.fn().mockResolvedValue(null),
    commitSend: vi.fn().mockResolvedValue(null),
    commitResend: vi.fn().mockResolvedValue(null),
    beginRevoke: vi.fn().mockImplementation(async (args: { operationId: string }) => ({
      operationId: args.operationId,
      status: "started",
    })),
    finalizeRevoke: vi.fn().mockResolvedValue(null),
    findRevokeOperation: vi.fn().mockResolvedValue(null),
    cancelEmailJobs: vi.fn().mockResolvedValue(null),
    findPendingGroupInvitation: vi.fn().mockResolvedValue(null),
    revokeGroupInvitation: vi.fn().mockResolvedValue(null),
    enrichList: vi.fn().mockResolvedValue({ groupNames: [], emailStatuses: [] }),
  };
  const clerk = {
    createInvitation: vi.fn().mockResolvedValue({ id: "inv_new", url: URL_1 }),
    revokeInvitation: vi.fn().mockResolvedValue(undefined),
    getInvitationList: vi.fn().mockResolvedValue({ data: [invitation()], totalCount: 1 }),
  };
  const deps: ServiceInvitationFlowDeps = {
    backend,
    clerk,
    buildRedirectUrl: vi.fn((raw: string) => raw),
    createNonce: () => "nonce-1",
    warn: vi.fn(),
    ...overrides,
  };
  return { deps, backend, clerk };
}

describe("sendServiceInvitation", () => {
  it("Clerkへ notify:false・expiresInDays:7・ignoreExisting:false・source付きで招待を作り、返ったurlで送信ジョブを確定する", async () => {
    const { deps, backend, clerk } = createDeps();
    const result = await sendServiceInvitation(deps, {
      email: "Invitee@Example.test",
      reason: "家族を招待",
      redirectUrl: REDIRECT,
    });

    expect(result).toEqual({ clerkInvitationId: "inv_new" });
    expect(clerk.createInvitation).toHaveBeenCalledWith({
      emailAddress: "Invitee@Example.test",
      redirectUrl: REDIRECT,
      expiresInDays: 7,
      notify: false,
      ignoreExisting: false,
      publicMetadata: { source: "system_admin" },
    });
    expect(backend.commitSend).toHaveBeenCalledWith({
      clerkInvitationId: "inv_new",
      email: "Invitee@Example.test",
      invitationUrl: URL_1,
      reason: "家族を招待",
    });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
  });

  it("検証（配信停止・登録済みなど）で拒否されたら、Clerkの招待を作らない", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.prepareSend.mockRejectedValue(new ConvexError("このメールアドレスには配信できません"));

    await expect(
      sendServiceInvitation(deps, { email: "a@example.test", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("配信できません");
    expect(clerk.createInvitation).not.toHaveBeenCalled();
    expect(backend.commitSend).not.toHaveBeenCalled();
  });

  it("戻り先URLが不正ならClerkの招待を作らない", async () => {
    const { deps, clerk } = createDeps({
      buildRedirectUrl: () => {
        throw new ConvexError("招待リンクの戻り先URLが許可されていません");
      },
    });
    await expect(
      sendServiceInvitation(deps, { email: "a@example.test", reason: "r", redirectUrl: "x" }),
    ).rejects.toThrow("許可されていません");
    expect(clerk.createInvitation).not.toHaveBeenCalled();
  });

  it.each([
    [
      "登録済み",
      { errors: [{ code: "form_identifier_exists", message: "That email address is taken" }] },
      "すでに登録されています",
    ],
    [
      "保留中の招待あり",
      { errors: [{ code: "duplicate_record", message: "duplicate invitation" }] },
      "すでに保留中の招待があります",
    ],
  ])(
    "Clerkが%sで拒否したら、日本語のエラーにして送信ジョブを作らない",
    async (_name, clerkError, expected) => {
      const { deps, backend, clerk } = createDeps();
      clerk.createInvitation.mockRejectedValue(clerkError);

      await expect(
        sendServiceInvitation(deps, {
          email: "a@example.test",
          reason: "r",
          redirectUrl: REDIRECT,
        }),
      ).rejects.toThrow(expected);
      expect(backend.commitSend).not.toHaveBeenCalled();
      expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    },
  );

  it("Clerkのその他のエラーは生メッセージを出さず固定の日本語にする", async () => {
    const { deps, clerk } = createDeps();
    clerk.createInvitation.mockRejectedValue(new Error("secret provider detail"));

    const error = await sendServiceInvitation(deps, {
      email: "a@example.test",
      reason: "r",
      redirectUrl: REDIRECT,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConvexError);
    expect(String((error as ConvexError<string>).data)).not.toContain("secret");
  });

  it("確定が取り消し済みで拒まれ、送信側の補償取り消しが通ったら、開始済みの取り消し操作を同じIDで確定する", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.commitSend.mockRejectedValue(
      new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend),
    );
    backend.findRevokeOperation.mockResolvedValue({ operationId: "op-b", status: "started" });

    await expect(
      sendServiceInvitation(deps, {
        email: "invitee@example.test",
        reason: "r",
        redirectUrl: REDIRECT,
      }),
    ).rejects.toThrow(SERVICE_INVITATION_ERRORS.revokedDuringResend);
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "op-b" });
  });

  it("補償取り消しが失敗したら、取り消し操作は確定しない（取り消した側の再試行に任せる）", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.commitSend.mockRejectedValue(
      new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend),
    );
    backend.findRevokeOperation.mockResolvedValue({ operationId: "op-b", status: "started" });
    clerk.revokeInvitation.mockRejectedValue(new Error("clerk down"));

    await expect(
      sendServiceInvitation(deps, {
        email: "invitee@example.test",
        reason: "r",
        redirectUrl: REDIRECT,
      }),
    ).rejects.toThrow(SERVICE_INVITATION_ERRORS.revokedDuringResend);
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("確定の前に招待が取り消されていたら、送信準備の失敗ではなく取り消し済みと伝える", async () => {
    const { deps, backend } = createDeps();
    backend.commitSend.mockRejectedValue(
      new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend),
    );
    await expect(
      sendServiceInvitation(deps, {
        email: "invitee@example.test",
        reason: "r",
        redirectUrl: REDIRECT,
      }),
    ).rejects.toThrow(SERVICE_INVITATION_ERRORS.revokedDuringResend);
  });

  it("送信ジョブを作れなかったら、作ったClerkの招待を取り消して pending で残さない", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.commitSend.mockRejectedValue(new Error("enqueue failed"));

    await expect(
      sendServiceInvitation(deps, { email: "a@example.test", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("招待を作成しませんでした");
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
  });

  it("取り消しにも失敗したら、保留中の招待が残りうると伝え、警告には招待IDだけを出す", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.commitSend.mockRejectedValue(new Error("enqueue failed"));
    clerk.revokeInvitation.mockRejectedValue(new Error("clerk down"));

    await expect(
      sendServiceInvitation(deps, {
        email: "secret-recipient@example.test",
        reason: "r",
        redirectUrl: REDIRECT,
      }),
    ).rejects.toThrow("一覧に保留中として残っている可能性があります");
    const warnings = JSON.stringify(vi.mocked(deps.warn).mock.calls);
    expect(warnings).toContain("inv_new");
    expect(warnings).not.toContain(URL_1);
    expect(warnings).not.toContain("ticket=t1");
    expect(warnings).not.toContain("secret-recipient");
  });

  it("urlが無く、作った招待の取り消しにも失敗したら、保留中の招待が残りうると伝える", async () => {
    const { deps, clerk } = createDeps();
    clerk.createInvitation.mockResolvedValue({ id: "inv_new" });
    clerk.revokeInvitation.mockRejectedValue(new Error("clerk down"));

    await expect(
      sendServiceInvitation(deps, { email: "a@example.test", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("一覧に保留中として残っている可能性があります");
  });

  it("Clerkがurlを返さなかったら、招待を取り消して送信ジョブを作らない", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.createInvitation.mockResolvedValue({ id: "inv_new" });

    await expect(
      sendServiceInvitation(deps, { email: "a@example.test", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("招待URLを取得できなかった");
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
    expect(backend.commitSend).not.toHaveBeenCalled();
  });
});

describe("revokeServiceInvitation", () => {
  it("管理者からの招待はClerkを取り消し、監査ログを確定する", async () => {
    const { deps, backend, clerk } = createDeps();
    await revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤送信" });

    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    expect(backend.beginRevoke).toHaveBeenCalledWith({
      operationId: "revoke:nonce-1",
      clerkInvitationId: "inv_1",
      email: "invitee@example.test",
      reason: "誤送信",
    });
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "revoke:nonce-1" });
    expect(backend.revokeGroupInvitation).not.toHaveBeenCalled();
  });

  it("出所不明（Dashboard作成）の招待も同じ経路で取り消す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ publicMetadata: null })],
      totalCount: 1,
    });
    await revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "不要" });
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    expect(backend.finalizeRevoke).toHaveBeenCalled();
  });

  it("グループからの招待は、Clerkを直接取り消さず既存のグループ招待取り消しへ回す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ publicMetadata: { groupId: "g1", token: "tok-1" } })],
      totalCount: 1,
    });
    backend.findPendingGroupInvitation.mockResolvedValue({ groupId: "g1", invitationId: "gi1" });

    await revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤招待" });

    expect(backend.findPendingGroupInvitation).toHaveBeenCalledWith({
      groupInvitationToken: "tok-1",
      clerkInvitationId: "inv_1",
    });
    expect(backend.revokeGroupInvitation).toHaveBeenCalledWith({
      groupId: "g1",
      invitationId: "gi1",
      reason: "誤招待",
    });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("グループ由来でも groupInvitations が pending でなければ、Clerkの取り消しと監査ログで閉じる", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ publicMetadata: { groupId: "g1", token: "tok-1" } })],
      totalCount: 1,
    });
    backend.findPendingGroupInvitation.mockResolvedValue(null);

    await revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "整理" });
    expect(backend.revokeGroupInvitation).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    expect(backend.finalizeRevoke).toHaveBeenCalled();
  });

  it.each(["accepted", "revoked", "expired"])("%s の招待は取り消さない", async (status) => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({ data: [invitation({ status })], totalCount: 1 });
    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "r" }),
    ).rejects.toThrow("保留中の招待だけ");
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("Clerkでは取り消し済みで開始済み操作が残っていれば、同じ操作を確定して回復する", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ status: "revoked" })],
      totalCount: 1,
    });
    backend.findRevokeOperation.mockResolvedValue({ operationId: "op-1", status: "started" });

    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤送信" }),
    ).resolves.toBeNull();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "op-1" });
  });

  it("一覧が状態未指定で取り消し済みを返さなくても、開始済み操作があれば revoked で引き直して回復する", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockImplementation(async (params: { status?: string }) =>
      params.status === "revoked"
        ? { data: [invitation({ status: "revoked" })], totalCount: 1 }
        : { data: [], totalCount: 0 },
    );
    backend.findRevokeOperation.mockResolvedValue({ operationId: "op-1", status: "started" });

    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤送信" }),
    ).resolves.toBeNull();
    expect(clerk.getInvitationList).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: "inv_1", status: "revoked" }),
    );
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "op-1" });
  });

  it("開始済み操作が無ければ revoked で引き直さず『見つかりません』にする", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockImplementation(async (params: { status?: string }) =>
      params.status === "revoked"
        ? { data: [invitation({ status: "revoked" })], totalCount: 1 }
        : { data: [], totalCount: 0 },
    );

    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "r" }),
    ).rejects.toThrow("見つかりません");
    expect(clerk.getInvitationList).toHaveBeenCalledTimes(1);
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("一覧に無いIDは『見つかりません』にして何も変更しない", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ id: "inv_other" })],
      totalCount: 1,
    });
    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "r" }),
    ).rejects.toThrow("見つかりません");
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("Clerkの取り消しに失敗したら監査ログを残さず、pendingのままと伝える", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.revokeInvitation.mockRejectedValue(new Error("clerk down"));
    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "r" }),
    ).rejects.toThrow("状態は保留中のまま");
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("管理者でなければ、Clerkを呼ぶ前に拒否される", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.prepareOperation.mockRejectedValue(new ConvexError("システム管理者権限が必要です"));
    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "r" }),
    ).rejects.toThrow("システム管理者権限が必要です");
    expect(clerk.getInvitationList).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
  });
});

describe("resendServiceInvitation", () => {
  it("Clerkがurlを返す招待は、旧招待を取り消さずそのurlで送信ジョブを作り直す", async () => {
    const { deps, backend, clerk } = createDeps();
    const result = await resendServiceInvitation(deps, {
      invitationId: "inv_1",
      reason: "届かない",
      redirectUrl: REDIRECT,
    });

    expect(result).toEqual({ clerkInvitationId: "inv_1", recreated: false });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(clerk.createInvitation).not.toHaveBeenCalled();
    expect(backend.commitResend).toHaveBeenCalledWith({
      clerkInvitationId: "inv_1",
      email: "invitee@example.test",
      invitationUrl: URL_1,
      reason: "届かない",
      nonce: "nonce-1",
      expiresAt: 2_000,
    });
  });

  it("Clerkが有効期限を返さない招待は、期限を渡さない（メールは期間を断定しない）", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ expiresAt: null })],
      totalCount: 1,
    });
    await resendServiceInvitation(deps, {
      invitationId: "inv_1",
      reason: "r",
      redirectUrl: REDIRECT,
    });
    expect(backend.commitResend.mock.calls[0]?.[0]).not.toHaveProperty("expiresAt");
  });

  it("確定の後に取り消されていたと分かったら、今作ったジョブを止め、取り消されていると伝える", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 }) // 最初の取得
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 }) // 確定の直前の再確認
      .mockResolvedValueOnce({ data: [invitation({ status: "revoked" })], totalCount: 1 }); // 確定の後

    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("招待は取り消されています");

    expect(backend.commitResend).toHaveBeenCalledTimes(1);
    expect(backend.cancelEmailJobs).toHaveBeenCalledWith({ clerkInvitationId: "inv_1" });
  });

  it("確定の後にClerkが招待を返さなくなっていても、取り消しとみなしてジョブを止める", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 })
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 })
      .mockResolvedValueOnce({ data: [], totalCount: 0 });
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("招待は取り消されています");
    expect(backend.cancelEmailJobs).toHaveBeenCalled();
  });

  it("確定の後の再確認でClerkを読めなければ、判定できないので成功にして警告だけ残す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 })
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 })
      .mockRejectedValueOnce(new Error("clerk down"));
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).resolves.toEqual({ clerkInvitationId: "inv_1", recreated: false });
    expect(backend.cancelEmailJobs).not.toHaveBeenCalled();
    expect(deps.warn).toHaveBeenCalled();
  });

  it("再送回数の上限は、再送の失敗の汎用文言にせずそのまま伝える", async () => {
    const { deps, backend } = createDeps();
    backend.commitResend.mockRejectedValue(
      new ConvexError(SERVICE_INVITATION_ERRORS.resendLimitReached),
    );
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("再送回数が上限");
  });

  it("確定の直前に取り消されていたら、再送を成功にせず送信ジョブを作らない", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList
      .mockResolvedValueOnce({ data: [invitation()], totalCount: 1 })
      .mockResolvedValueOnce({ data: [invitation({ status: "revoked" })], totalCount: 1 });

    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("保留中の招待だけ");
    expect(backend.commitResend).not.toHaveBeenCalled();
  });

  it("urlが無い招待は、旧招待を取り消して同じ条件で作り直し、新しいurlで送る", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ url: undefined })],
      totalCount: 1,
    });
    clerk.createInvitation.mockResolvedValue({
      id: "inv_new",
      url: "https://clerk.example/v1/tickets/accept?ticket=t2",
    });

    const result = await resendServiceInvitation(deps, {
      invitationId: "inv_1",
      reason: "届かない",
      redirectUrl: REDIRECT,
    });

    expect(result).toEqual({ clerkInvitationId: "inv_new", recreated: true });
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    expect(clerk.createInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        emailAddress: "invitee@example.test",
        expiresInDays: 7,
        notify: false,
        ignoreExisting: false,
        publicMetadata: { source: "system_admin" },
      }),
    );
    expect(backend.commitResend).toHaveBeenCalledWith(
      expect.objectContaining({
        clerkInvitationId: "inv_new",
        invitationUrl: "https://clerk.example/v1/tickets/accept?ticket=t2",
        // 旧招待の取り消しは、同じ確定で監査に残す
        previousClerkInvitationId: "inv_1",
        revokeOperationId: "revoke:nonce-1",
        recreated: true,
      }),
    );
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
  });

  it("作り直した後に確定できなかったら、新しい招待を取り消して pending で残さない", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ url: undefined })],
      totalCount: 1,
    });
    backend.commitResend.mockRejectedValue(new Error("enqueue failed"));

    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("招待は取り消されました。招待の送信からやり直してください");
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
    // 旧招待を取り消した事実を監査に残す
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "revoke:nonce-1" });
  });

  it("urlがある招待の確定に失敗しても、既存の招待は取り消さない", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.commitResend.mockRejectedValue(new Error("enqueue failed"));
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("再送できませんでした");
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
  });

  it("グループからの招待は再送できない", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ publicMetadata: { groupId: "g1", token: "t" } })],
      totalCount: 1,
    });
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("グループからの招待");
    expect(backend.commitResend).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
  });

  it.each(["accepted", "revoked", "expired"])("%s の招待は再送できない", async (status) => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({ data: [invitation({ status })], totalCount: 1 });
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("保留中の招待だけ");
    expect(backend.commitResend).not.toHaveBeenCalled();
  });

  it("配信停止中のアドレスは、旧招待を取り消す前に拒否する", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [invitation({ url: undefined })],
      totalCount: 1,
    });
    backend.assertDeliverable.mockRejectedValue(new ConvexError("配信できません"));

    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("配信できません");
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(backend.commitResend).not.toHaveBeenCalled();
  });

  it("管理者でなければ、Clerkを呼ぶ前に拒否される", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.prepareOperation.mockRejectedValue(new ConvexError("システム管理者権限が必要です"));
    await expect(
      resendServiceInvitation(deps, { invitationId: "inv_1", reason: "r", redirectUrl: REDIRECT }),
    ).rejects.toThrow("システム管理者権限が必要です");
    expect(clerk.getInvitationList).not.toHaveBeenCalled();
  });
});

describe("取り消し後の確定の失敗（P2-2）", () => {
  it("確定が1回失敗しても、再試行で監査を残せれば成功にする", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.finalizeRevoke.mockRejectedValueOnce(new Error("conflict"));

    await revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤送信" });

    expect(clerk.revokeInvitation).toHaveBeenCalledTimes(1);
    expect(backend.finalizeRevoke).toHaveBeenCalledTimes(2);
  });

  it("再試行も失敗したら、開始済み操作を残し、取り消しは完了したと固定の文言で伝える。警告には招待IDだけを出す", async () => {
    const { deps, backend } = createDeps();
    backend.finalizeRevoke.mockRejectedValue(new Error("db down"));

    await expect(
      revokeServiceInvitation(deps, { invitationId: "inv_1", reason: "誤送信" }),
    ).rejects.toThrow("取り消しは完了しましたが、監査の記録に失敗しました");

    expect(backend.finalizeRevoke).toHaveBeenCalledTimes(2);
    const warnings = JSON.stringify(vi.mocked(deps.warn).mock.calls);
    expect(warnings).toContain("inv_1");
    expect(warnings).not.toContain("invitee@example.test");
  });
});

describe("再送で作り直す経路の失敗（P2-3）", () => {
  const noUrl = () => ({ data: [invitation({ url: undefined })], totalCount: 1 });
  const resend = (deps: ServiceInvitationFlowDeps) =>
    resendServiceInvitation(deps, {
      invitationId: "inv_1",
      reason: "届かない",
      redirectUrl: REDIRECT,
    });

  it("旧招待を取り消した後に再作成が失敗したら、やり直しを案内し、旧招待の取り消しを監査に残す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    clerk.createInvitation.mockRejectedValue({ errors: [{ code: "duplicate_record" }] });

    const error = await resend(deps).catch((caught: unknown) => caught);
    expect(String((error as ConvexError<string>).data)).toBe(
      "招待は取り消されました。招待の送信からやり直してください",
    );
    expect(String((error as ConvexError<string>).data)).not.toContain("時間をおいて");
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "revoke:nonce-1" });
    expect(backend.commitResend).not.toHaveBeenCalled();
  });

  it("再作成のurl欠落で新しい招待の取り消しにも失敗したら、保留中が残りうると伝える", async () => {
    const { deps, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    clerk.createInvitation.mockResolvedValue({ id: "inv_new" });
    clerk.revokeInvitation.mockImplementation(async (id: string) => {
      if (id === "inv_new") throw new Error("clerk down");
    });

    await expect(resend(deps)).rejects.toThrow("一覧に保留中として残っている可能性があります");
  });

  it("再作成後の確定に失敗したら、新しい招待を取り消し、旧招待の取り消しを監査に残してやり直しを案内する", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    backend.commitResend.mockRejectedValue(new Error("enqueue failed"));

    await expect(resend(deps)).rejects.toThrow("招待の送信からやり直してください");
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
    expect(backend.finalizeRevoke).toHaveBeenCalledWith({ operationId: "revoke:nonce-1" });
  });

  it("再作成後の確定に失敗し、新しい招待の取り消しにも失敗したら、保留中が残りうると伝える", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    backend.commitResend.mockRejectedValue(new Error("enqueue failed"));
    clerk.revokeInvitation.mockImplementation(async (id: string) => {
      if (id === "inv_new") throw new Error("clerk down");
    });

    await expect(resend(deps)).rejects.toThrow("一覧に保留中として残っている可能性があります");
  });

  it("旧招待の取り消しの監査を確定できなくても、操作は残り同じエラー文言を返す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    clerk.createInvitation.mockRejectedValue(new Error("clerk down"));
    backend.finalizeRevoke.mockRejectedValue(new Error("db down"));

    await expect(resend(deps)).rejects.toThrow("招待の送信からやり直してください");
    expect(backend.finalizeRevoke).toHaveBeenCalledTimes(2);
  });

  it("旧招待の取り消し自体に失敗したら、何も変わっていないので再試行を案内する", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue(noUrl());
    clerk.revokeInvitation.mockRejectedValue(new Error("clerk down"));

    await expect(resend(deps)).rejects.toThrow("再送できませんでした");
    expect(backend.finalizeRevoke).not.toHaveBeenCalled();
    expect(clerk.createInvitation).not.toHaveBeenCalled();
  });
});

describe("listServiceInvitations", () => {
  it("管理者でなければ、Clerkを呼ぶ前に拒否される", async () => {
    const { deps, backend, clerk } = createDeps();
    backend.authorize.mockRejectedValue(new ConvexError("システム管理者権限が必要です"));
    await expect(listServiceInvitations(deps, { limit: 20, offset: 0 })).rejects.toThrow(
      "システム管理者権限が必要です",
    );
    expect(clerk.getInvitationList).not.toHaveBeenCalled();
  });

  it("状態・招待元・グループ名・送信状況を付けて返し、取り消し済みはstatus指定で取る", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({
      data: [
        invitation({ id: "inv_a" }),
        invitation({
          id: "inv_b",
          emailAddress: "b@example.test",
          publicMetadata: { groupId: "g1", token: "t" },
        }),
        invitation({
          id: "inv_c",
          emailAddress: "c@example.test",
          status: "accepted",
          publicMetadata: null,
        }),
      ],
      totalCount: 3,
    });
    backend.enrichList.mockResolvedValue({
      groupNames: [{ groupId: "g1", name: "山田家" }],
      emailStatuses: [
        { clerkInvitationId: "inv_a", status: "bounced", errorCode: "x", updatedAt: 5 },
      ],
    });

    const result = await listServiceInvitations(deps, {
      status: "pending",
      query: " invitee ",
      limit: 20,
      offset: 40,
    });

    expect(clerk.getInvitationList).toHaveBeenCalledWith({
      status: "pending",
      query: "invitee",
      limit: 20,
      offset: 40,
    });
    expect(backend.enrichList).toHaveBeenCalledWith({
      clerkInvitationIds: ["inv_a", "inv_b", "inv_c"],
      groupIds: ["g1"],
      queryHash: "3c68f5a90d6064af85a05bca9cd70c3675d43534d4dfbd47add47b3a31232261",
      resultCount: 3,
    });
    expect(result.totalCount).toBe(3);
    expect(result.items).toEqual([
      expect.objectContaining({
        id: "inv_a",
        status: "pending",
        origin: "system_admin",
        groupName: null,
        emailStatus: { status: "bounced", errorCode: "x" },
        canResend: true,
        canRevoke: true,
      }),
      expect.objectContaining({
        id: "inv_b",
        origin: "group",
        groupName: "山田家",
        emailStatus: null,
        canResend: false,
        canRevoke: true,
      }),
      expect.objectContaining({
        id: "inv_c",
        status: "accepted",
        origin: "unknown",
        canResend: false,
        canRevoke: false,
      }),
    ]);
  });

  it.each([
    [Number.NaN, Number.POSITIVE_INFINITY],
    [Number.POSITIVE_INFINITY, Number.NaN],
    [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ])(
    "limit=%s・offset=%s のような有限でない値は、Clerkへ渡す前に有限な範囲へ置き換える",
    async (limit, offset) => {
      const { deps, clerk } = createDeps();
      clerk.getInvitationList.mockResolvedValue({ data: [], totalCount: 0 });
      await listServiceInvitations(deps, { limit, offset });
      const sent = clerk.getInvitationList.mock.calls[0]?.[0] as { limit: number; offset: number };
      expect(Number.isFinite(sent.limit) && sent.limit >= 1 && sent.limit <= 50).toBe(true);
      expect(Number.isFinite(sent.offset) && sent.offset >= 0).toBe(true);
    },
  );

  it("limitは1〜50、offsetは0以上に丸める", async () => {
    const { deps, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({ data: [], totalCount: 0 });
    await listServiceInvitations(deps, { limit: 9999, offset: -5 });
    expect(clerk.getInvitationList).toHaveBeenCalledWith({ limit: 50, offset: 0 });
  });

  it("クエリなしでも、空クエリのハッシュと結果件数をenrichへ渡す", async () => {
    const { deps, backend, clerk } = createDeps();
    clerk.getInvitationList.mockResolvedValue({ data: [], totalCount: 0 });
    await listServiceInvitations(deps, { limit: 20, offset: 0 });
    expect(backend.enrichList).toHaveBeenCalledWith({
      clerkInvitationIds: [],
      groupIds: [],
      queryHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      resultCount: 0,
    });
  });
});
