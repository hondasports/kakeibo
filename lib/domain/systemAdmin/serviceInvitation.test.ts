import { describe, expect, it } from "vitest";
import {
  SERVICE_INVITATION_ERRORS,
  canResendInvitation,
  canRevokeInvitation,
  classifyInvitationOrigin,
  describeClerkCreateInvitationError,
  invitationEmailJobKey,
  invitationEmailJobKeyPrefix,
  buildResendNonce,
} from "./serviceInvitation";

describe("classifyInvitationOrigin", () => {
  it.each([
    [{ source: "system_admin" }, { kind: "system_admin" }],
    [
      { groupId: "g1", token: "t1" },
      { kind: "group", groupId: "g1", token: "t1" },
    ],
    [{ groupId: "g1" }, { kind: "group", groupId: "g1", token: null }],
    [
      { groupId: "g1", source: "system_admin" },
      { kind: "group", groupId: "g1", token: null },
    ],
    [{}, { kind: "unknown" }],
    [{ source: "other" }, { kind: "unknown" }],
    [{ groupId: "" }, { kind: "unknown" }],
    [null, { kind: "unknown" }],
    [undefined, { kind: "unknown" }],
  ])("%j を分類する", (metadata, expected) => {
    expect(classifyInvitationOrigin(metadata as Record<string, unknown> | null)).toEqual(expected);
  });
});

describe("canResendInvitation / canRevokeInvitation", () => {
  it("再送は pending の管理者・不明な出所の招待だけ", () => {
    expect(canResendInvitation("pending", { kind: "system_admin" })).toBe(true);
    expect(canResendInvitation("pending", { kind: "unknown" })).toBe(true);
    expect(canResendInvitation("pending", { kind: "group", groupId: "g", token: "t" })).toBe(false);
    for (const status of ["accepted", "revoked", "expired"] as const) {
      expect(canResendInvitation(status, { kind: "system_admin" })).toBe(false);
    }
  });

  it("取り消しは pending だけ", () => {
    expect(canRevokeInvitation("pending")).toBe(true);
    expect(canRevokeInvitation("accepted")).toBe(false);
    expect(canRevokeInvitation("revoked")).toBe(false);
    expect(canRevokeInvitation("expired")).toBe(false);
  });
});

describe("describeClerkCreateInvitationError", () => {
  it("登録済みのコードを日本語にする", () => {
    expect(
      describeClerkCreateInvitationError({ errors: [{ code: "form_identifier_exists" }] }),
    ).toBe(SERVICE_INVITATION_ERRORS.alreadyRegistered);
  });

  it("招待済みのコード・文言を日本語にする", () => {
    expect(describeClerkCreateInvitationError({ errors: [{ code: "duplicate_record" }] })).toBe(
      SERVICE_INVITATION_ERRORS.alreadyInvited,
    );
    expect(
      describeClerkCreateInvitationError({
        errors: [{ code: "unknown", longMessage: "There is already a pending invitation" }],
      }),
    ).toBe(SERVICE_INVITATION_ERRORS.alreadyInvited);
  });

  it.each([new Error("boom"), null, undefined, { errors: "x" }, { errors: [{ code: 1 }] }])(
    "それ以外は固定の文言にし、生メッセージを含めない（%j）",
    (error) => {
      expect(describeClerkCreateInvitationError(error)).toBe(
        SERVICE_INVITATION_ERRORS.createFailed,
      );
    },
  );
});

describe("invitationEmailJobKey", () => {
  it("招待IDの前方一致で突き合わせられ、別の招待IDとは前方一致しない", () => {
    expect(invitationEmailJobKey("inv_1", "initial")).toBe("service_invitation:inv_1:initial");
    expect(
      invitationEmailJobKey("inv_1", "resend:5").startsWith(invitationEmailJobKeyPrefix("inv_1")),
    ).toBe(true);
    expect(
      invitationEmailJobKey("inv_10", "initial").startsWith(invitationEmailJobKeyPrefix("inv_1")),
    ).toBe(false);
  });
});

describe("buildResendNonce", () => {
  it("時刻順にキーが並び、初回（initial）より後ろになる。同時刻でもuuidで一意", () => {
    const keys = [
      invitationEmailJobKey("inv_1", "initial"),
      invitationEmailJobKey("inv_1", `resend:${buildResendNonce(9, "b")}`),
      invitationEmailJobKey("inv_1", `resend:${buildResendNonce(10, "a")}`),
      invitationEmailJobKey("inv_1", `resend:${buildResendNonce(1_700_000_000_000, "a")}`),
    ];
    expect([...keys].sort()).toEqual(keys);
    expect(buildResendNonce(5, "x")).not.toBe(buildResendNonce(5, "y"));
  });
});
