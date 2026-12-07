import { describe, it, expect, beforeAll } from "vitest";
import type { TransactionalEmailType } from "./model";
import {
  buildTransactionalEmail,
  validatePayloadForTemplate,
  getTemplateSubject,
} from "./templateFactory";

describe("templateFactory", () => {
  beforeAll(() => {
    process.env.APP_BASE_URL = "https://suzumemo.test";
  });

  it("builds email_delivery_test email", async () => {
    const built = await buildTransactionalEmail("email_delivery_test", {
      to: "user@example.com",
      groupName: "family",
    });
    expect(built.subject).toBe("Suzumemo メール配信テスト");
    expect(built.html).toContain("user@example.com");
    expect(built.text).toContain("user@example.com");
  });

  it("builds service_invitation email with the invitation URL and expiry", async () => {
    const invitationUrl = "https://clerk.example/v1/tickets/accept?ticket=abc";
    const built = await buildTransactionalEmail("service_invitation", {
      invitationUrl,
      expiresInDays: 7,
    });
    expect(built.subject).toBe("Suzumemoへのご招待");
    expect(built.html).toContain("ticket=abc");
    expect(built.html).toContain("招待を受け入れる");
    expect(built.html).toContain("7");
    expect(built.text).toContain(invitationUrl);
    expect(built.text).not.toContain("通知設定");
  });

  it("service_invitation: 再送で実際の期限が分かるときは、日数ではなくその日時（日本時間）を案内する", async () => {
    const built = await buildTransactionalEmail("service_invitation", {
      invitationUrl: "https://clerk.example/x",
      expiresAt: Date.UTC(2026, 11, 10, 3, 0, 0),
    });
    expect(built.text).toContain("2026年12月10日 12:00");
    expect(built.text).toContain("日本時間");
    expect(built.text).not.toContain("7日間");
  });

  it("service_invitation: 期限が不明なら期間を断定しない", async () => {
    const built = await buildTransactionalEmail("service_invitation", {
      invitationUrl: "https://clerk.example/x",
    });
    expect(built.text).not.toMatch(/日間|までです/);
    expect(built.text).toContain("管理者へお問い合わせください");
  });

  it.each([
    ["URLでない文字列", { invitationUrl: "not a url", expiresInDays: 7 }],
    ["http/https以外のURL", { invitationUrl: "javascript:alert(1)", expiresInDays: 7 }],
    ["有効日数が0", { invitationUrl: "https://clerk.example/x", expiresInDays: 0 }],
    ["URLが無い", { expiresInDays: 7 }],
  ])("rejects an invalid service_invitation payload: %s", (_name, payload) => {
    expect(validatePayloadForTemplate("service_invitation", payload).success).toBe(false);
  });

  it("builds group_invitation email with group name, inviter name, URL and expiry", async () => {
    const invitationUrl = "https://clerk.example/group/ticket?ticket=abc";
    const built = await buildTransactionalEmail("group_invitation", {
      invitationUrl,
      groupName: "佐藤家",
      inviterName: "佐藤太郎",
      expiresInDays: 7,
    });

    expect(built.subject).toBe("Suzumemoのグループへのご招待");
    expect(built.html).toContain("佐藤家");
    expect(built.html).toContain("佐藤太郎");
    expect(built.html).toContain("ticket=abc");
    expect(built.html).toContain("7");
    expect(built.text).toContain(invitationUrl);
    expect(built.text).toContain("佐藤家");
    expect(built.text).toContain("佐藤太郎");
  });

  it("builds group_invitation email without inviter name when it is absent", async () => {
    const invitationUrl = "https://clerk.example/group/ticket?ticket=abc";
    const built = await buildTransactionalEmail("group_invitation", {
      invitationUrl,
      groupName: "佐藤家",
      expiresInDays: 7,
    });

    expect(built.subject).toBe("Suzumemoのグループへのご招待");
    expect(built.html).toContain(
      "Suzumemo（スズメモ）のグループ「佐藤家」への招待が届いています。",
    );
    expect(built.text).toContain(
      "Suzumemo（スズメモ）のグループ「佐藤家」への招待が届いています。",
    );
    expect(built.html).not.toContain("undefined");
    expect(built.text).not.toContain("undefined");
    expect(built.html).not.toContain("owner-secret@example.test");
    expect(built.text).not.toContain("owner-secret@example.test");
  });

  it("escapes group and inviter names in group_invitation HTML", async () => {
    const built = await buildTransactionalEmail("group_invitation", {
      invitationUrl: "https://clerk.example/group/ticket?ticket=abc",
      groupName: "<script>alert('group')</script>",
      inviterName: "<script>alert('inviter')</script>",
      expiresInDays: 7,
    });

    expect(built.html).not.toContain("<script>alert('group')</script>");
    expect(built.html).not.toContain("<script>alert('inviter')</script>");
    expect(built.html).toContain("&lt;script&gt;");
  });

  it.each([
    [
      "javascript URL",
      {
        invitationUrl: "javascript:alert(1)",
        groupName: "佐藤家",
        inviterName: "佐藤太郎",
        expiresInDays: 7,
      },
    ],
    [
      "空のgroupName",
      {
        invitationUrl: "https://clerk.example/x",
        groupName: "  ",
        inviterName: "佐藤太郎",
        expiresInDays: 7,
      },
    ],
    [
      "空のinviterName",
      {
        invitationUrl: "https://clerk.example/x",
        groupName: "佐藤家",
        inviterName: "",
        expiresInDays: 7,
      },
    ],
    [
      "expiresInDaysなし",
      {
        invitationUrl: "https://clerk.example/x",
        groupName: "佐藤家",
        inviterName: "佐藤太郎",
      },
    ],
  ])("rejects an invalid group_invitation payload: %s", (_name, payload) => {
    expect(validatePayloadForTemplate("group_invitation", payload).success).toBe(false);
  });

  it("validates email_delivery_test payload", () => {
    const valid = validatePayloadForTemplate("email_delivery_test", { to: "user@example.com" });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toEqual({ to: "user@example.com" });
    }

    const invalid = validatePayloadForTemplate("email_delivery_test", { to: 123 });
    expect(invalid.success).toBe(false);
  });

  it("builds group_membership_removed email", async () => {
    const built = await buildTransactionalEmail("group_membership_removed", {
      groupName: " 山田 家 ",
    });
    expect(built.subject).toBe("「山田 家」から外れました | Suzumemo");
    expect(built.html).toContain("山田 家");
    expect(built.html).toContain("メンバーではなくなりました");
    expect(built.text).toContain("Suzumemoを開く");
    expect(built.text).toContain("https://suzumemo.test/");
    expect(built.text).toContain("Suzumemoの重要な状態変更");
  });

  it("builds group_role_changed email for member -> owner", async () => {
    const built = await buildTransactionalEmail("group_role_changed", {
      groupName: "山田家",
      previousRole: "member",
      newRole: "owner",
    });
    expect(built.subject).toBe("「山田家」での権限が変更されました | Suzumemo");
    expect(built.text).toContain("メンバーからオーナーへ変更されました");
    expect(built.text).toContain("グループ管理を行えるようになりました");
    expect(built.text).toContain("https://suzumemo.test/settings");
  });

  it("builds group_role_changed email for owner -> member", async () => {
    const built = await buildTransactionalEmail("group_role_changed", {
      groupName: "山田家",
      previousRole: "owner",
      newRole: "member",
    });
    expect(built.text).toContain("オーナーからメンバーへ変更されました");
    expect(built.text).toContain("グループへの所属と家計データの利用は継続できます");
  });

  it("rejects group_role_changed payload with same roles", () => {
    const result = validatePayloadForTemplate("group_role_changed", {
      groupName: "山田家",
      previousRole: "member",
      newRole: "member",
    });
    expect(result.success).toBe(false);
  });

  it("builds group_ownership_received email", async () => {
    const built = await buildTransactionalEmail("group_ownership_received", {
      groupName: "山田家",
    });
    expect(built.subject).toBe("「山田家」のオーナーになりました | Suzumemo");
    expect(built.text).toContain("オーナー権限を受け取りました");
    expect(built.text).toContain("https://suzumemo.test/settings");
  });

  it("builds group_ownership_transferred email", async () => {
    const built = await buildTransactionalEmail("group_ownership_transferred", {
      groupName: "山田家",
      newOwnerDisplayName: "花子",
    });
    expect(built.subject).toBe("「山田家」のオーナー権限を譲渡しました | Suzumemo");
    expect(built.text).toContain("花子さんへ譲渡しました");
    expect(built.text).toContain("あなたの権限はメンバーへ変更されています");
    expect(built.text).toContain("https://suzumemo.test/settings");
  });

  it("rejects group_ownership_transferred with empty newOwnerDisplayName", () => {
    const result = validatePayloadForTemplate("group_ownership_transferred", {
      groupName: "山田家",
      newOwnerDisplayName: "  ",
    });
    expect(result.success).toBe(false);
  });

  it("builds group_deleted email", async () => {
    const built = await buildTransactionalEmail("group_deleted", { groupName: "山田家" });
    expect(built.subject).toBe("「山田家」が削除されました | Suzumemo");
    expect(built.text).toContain("「山田家」が削除されました");
    expect(built.text).toContain("家計データも削除され");
    expect(built.text).toContain("https://suzumemo.test/");
  });

  it("builds group_deletion_failed email with a direct status link", async () => {
    const built = await buildTransactionalEmail("group_deletion_failed", {
      groupName: "山田家",
      jobId: "job-123",
    });
    expect(built.subject).toBe("「山田家」の削除を完了できませんでした | Suzumemo");
    expect(built.text).toContain("https://suzumemo.test/group/delete/status/job-123");
  });

  it("rejects group_deletion_failed without a jobId", () => {
    expect(
      validatePayloadForTemplate("group_deletion_failed", { groupName: "山田家" }).success,
    ).toBe(false);
  });

  it("builds ai_review_required email", async () => {
    const built = await buildTransactionalEmail("ai_review_required", { pendingCount: 2 });
    expect(built.subject).toBe("確認が必要なレシートが2件あります | Suzumemo");
    expect(built.text).toContain("2件だけ確認したいところがあります");
    expect(built.text).toContain("https://suzumemo.test/weeks/current/input");
    expect(built.text).toContain("確認する");
  });

  it("rejects ai_review_required with invalid pendingCount", () => {
    expect(validatePayloadForTemplate("ai_review_required", { pendingCount: 0 }).success).toBe(
      false,
    );
    expect(validatePayloadForTemplate("ai_review_required", { pendingCount: 1.5 }).success).toBe(
      false,
    );
    expect(validatePayloadForTemplate("ai_review_required", { pendingCount: "2" }).success).toBe(
      false,
    );
  });

  it("rejects empty groupName", () => {
    expect(
      validatePayloadForTemplate("group_membership_removed", { groupName: "  " }).success,
    ).toBe(false);
    expect(validatePayloadForTemplate("group_deleted", { groupName: "" }).success).toBe(false);
  });

  it("returns subject for known template", () => {
    expect(getTemplateSubject("email_delivery_test")).toBe("Suzumemo メール配信テスト");
    expect(getTemplateSubject("group_membership_removed")).toBe(
      "「{groupName}」から外れました | Suzumemo",
    );
  });

  it("includes the notification settings link in HTML and text for all templates", async () => {
    const cases: Array<[TransactionalEmailType, unknown]> = [
      ["email_delivery_test", { to: "user@example.com" }],
      ["group_membership_removed", { groupName: "山田家" }],
      ["group_role_changed", { groupName: "山田家", previousRole: "member", newRole: "owner" }],
      ["group_ownership_received", { groupName: "山田家" }],
      ["group_ownership_transferred", { groupName: "山田家", newOwnerDisplayName: "花子" }],
      ["group_deletion_started", { groupName: "山田家" }],
      ["group_deletion_failed", { groupName: "山田家", jobId: "job-1" }],
      ["group_deleted", { groupName: "山田家" }],
      ["ai_review_required", { pendingCount: 2 }],
      ["account_deletion_completed", { leftGroupCount: 1, deletedGroupCount: 0 }],
    ];
    for (const [type, payload] of cases) {
      const built = await buildTransactionalEmail(type, payload);
      expect(built.html, `${type} html`).toContain("/settings#notifications");
      expect(built.html, `${type} html`).toContain("通知設定を変更");
      expect(built.text, `${type} text`).toContain("/settings#notifications");
    }
  });

  it("does not present the footer as an unsubscribe link", async () => {
    const built = await buildTransactionalEmail("group_deleted", { groupName: "山田家" });
    expect(built.text).toContain("個別に停止できません");
    expect(built.text).not.toContain("配信停止");
  });
});
