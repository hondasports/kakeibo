# グループ管理操作の共通ガードと危険操作パターン

このドキュメントは、管理機能 Phase1/Phase2 の mutation・UI 実装で共通利用する
権限ガードと危険操作の確認パターンを定義する。

境界とロール定義の正本は `docs/group-admin-permissions.md`。
本ドキュメントは **実装時のチェックリスト** を提供する。

関連 Issue: [#213](https://github.com/hondasports/kakeibo/issues/213)

## 1. Convex 側の共通部品

検証は2段に分かれる。**入口**（`convex/groups/`）で認証・所属・owner ロールを確認し、**usecase**（`lib/usecase/groups/`）で操作対象ごとの条件を確認する。

| 段 | 部品 | 場所 | 用途 |
| --- | --- | --- | --- |
| 入口 | `requireGroupOwner` | `convex/groups/membership.ts` | active group への所属と owner ロールを要求する。管理 mutation の既定 |
| 入口 | `requireGroupMembershipForGroup` + `assertGroupOwnerRole` | `convex/groups/membership.ts`・`convex/groups/adminGuards.ts` | 処理開始時に決めた `groupId` を固定する経路（招待の予約・確定）で、そのグループの所属と owner ロールを要求する |
| 入口（action） | `requireInvitationGroup` | `lib/domain/groups/invitationFlow.ts` | 招待 action で、グループの選択と owner ロールを要求する |
| usecase | `validateActiveGroupScope` | `lib/domain/groups/admin.ts` | 操作対象の `groupId` が active group と一致するか |
| usecase | `validateNotSelfOperator` | `lib/domain/groups/admin.ts` | 自分自身を対象にしない |
| usecase | `validateRemovableGroupMemberRole` | `lib/domain/groups/admin.ts` | owner ロールの解除を拒否する |
| usecase | `ownerTransition.assertAnotherOwnerRemains` | 実装は `convex/groups/adminGuards.ts` の `assertAnotherGroupOwnerRemains` | `owner` 降格時に別の owner が残ることを bounded read で確認する |

`validate*` は結果を返すだけで、例外を投げない。呼び出し側は必ず `success` を確認し、失敗なら `getGroupAdminErrorMessage` の文言で `ConvexError` を投げる。

### 1.1 owner-only mutation の実装パターン

入口（`convex/groups/`）:

```typescript
import { requireGroupOwner } from "./membership";

export async function exampleAdminMutationHandler(
  ctx: MutationCtx,
  args: { invitationId: Id<"groupInvitations"> },
) {
  const { groupId, userId } = await requireGroupOwner(ctx);
  return await exampleAdminUsecase({ groupId, userId }, createGroupMutationDeps(ctx), args);
}
```

usecase（`lib/usecase/groups/`）:

```typescript
import { getGroupAdminErrorMessage, validateActiveGroupScope } from "../../domain/groups/admin";

const invitation = await deps.invitations.findById(args.invitationId);
if (invitation === null) {
  throw new ConvexError("招待が見つかりません");
}
const scopeCheck = validateActiveGroupScope(ctx.groupId, invitation.groupId);
if (!scopeCheck.success) {
  throw new ConvexError(getGroupAdminErrorMessage(scopeCheck.error));
}
// ... 管理操作 ...
```

- 操作するグループは、クライアントの引数ではなく `requireGroupOwner` が返す `groupId` で決める。
- 招待など、別のグループに属しうる対象を ID で受け取るときは、読み込んだ対象の `groupId` を必ず `validateActiveGroupScope` で照合する。`groupId` を引数で受け取るときも同じ。例外は `requestGroupDeletion` の任意引数 `expectedGroupId` で、呼び出し側が想定した削除対象と active group のずれを検出する。渡されたときだけ usecase で `ctx.groupId` と直接比べ、専用の文言で拒否する。画面は、確認ダイアログを開いた時点のグループIDを渡す。
- メンバーを対象にするときは、`ctx.groupId` と対象ユーザーで所属を引き、同じグループにいることを確かめる（`removeMember` 参照）。

### 1.2 招待 action の owner 検証

Clerk API を呼ぶ action は DB コンテキストを持たないため、2回に分けて検証する。

1. Clerk API を呼ぶ前に、`getMyGroup` の結果を `requireInvitationGroup` で検証する（`lib/usecase/groups/clerkInvitationActions.ts` の `inviteMember`・`cancelPendingGroupInvitation`）。
2. 保存する mutation の入口で、認証主体の owner 権限をもう一度検証する。招待の予約・確定は `requireGroupMembershipForGroup` + `assertGroupOwnerRole`（`convex/groups/invitations.ts`）、取り消しは `requireGroupOwner`（`lib/convex/groups/invitationHandlers/revoke.ts`）。

1 は外部への操作を早く止めるためのもので、認可は 2 で確定する。2 を省略しない。

Clerk API は、2 の検証を行う mutation（招待なら予約、取り消しなら取り消し）が成功した後に呼ぶ。1 の直後に呼ぶと、その間に owner でなくなった人の外部操作を止められない。外部操作の後に確定の mutation があれば、そこでも検証する。

`requireInvitationGroup` は `ConvexError` ではなく `ClerkInvitationDomainError` を投げる。action の境界で `ConvexError` に変換する（`lib/convex/groups/clerkInvitationLib/inviteActions.ts` の `toConvexBoundaryError`）。

### 1.3 エラー表示方針

- サーバーは `ConvexError` に **ユーザーが次の行動を取れる日本語** を載せる
- 文言は、`validate*` の失敗なら `getGroupAdminErrorMessage`、それ以外の拒否なら `GROUP_ADMIN_ERROR_MESSAGES`（正本は `lib/domain/groups/admin.ts`）を使う。`lib/usecase/groups/groupAdminErrors.ts` と `convex/groups/adminGuards.ts` の `GROUP_ADMIN_ERRORS` は互換参照で、文言の正本にはしない
- クライアントは `src/features/auth/lib/convexError.ts` の `getConvexErrorMessage` で `Error.message` を表示する
- フォールバック文言は操作ごとに UI 側で用意し、サーバーメッセージを優先する

## 2. UI 側の危険操作パターン

| 部品 | 場所 | 用途 |
| --- | --- | --- |
| 確認ダイアログ | `src/features/group-admin/components/ConfirmDangerousActionDialog.tsx` | 不可逆・誤操作リスクのある管理操作前の確認 |
| エラー取得 | `src/features/auth/lib/convexError.ts` | mutation / action 失敗メッセージの表示 |

### 2.1 確認ダイアログが必須な操作（Phase1）

| 操作 | Issue | 確認文言の要点 |
| --- | --- | --- |
| メンバーのグループ解除 | #217 | Clerk アカウントは削除されないこと |
| pending 招待取り消し | #219 | 招待が無効になること |
| オーナー権限譲渡 | #222 | 譲渡先・譲渡後の自分の role・管理操作不可になること |
| グループ削除 | #224 | 物理削除・復旧不可・Clerk/ユーザーは削除されないこと |

軽微な変更（グループ名変更 #215）は確認ダイアログ任意。

### 2.2 UI 実装チェックリスト

セクション構成と owner/member の表示差分は `docs/group-admin-ui-layout.md` を正本とする。

- [x] `member` には管理ボタン・導線を表示しない
- [x] 危険操作は `ConfirmDangerousActionDialog` で確認してから mutation を呼ぶ
- [x] 確認中はキャンセル・確定ボタンを無効化する
- [x] 失敗時は `getConvexErrorMessage` でサーバーメッセージを表示する
- [x] 「ユーザー削除」など Clerk 削除と混同する文言を使わない

## 3. 自分自身への操作

| 操作 | 方針 |
| --- | --- |
| 自分をグループから外す | 禁止（`validateNotSelfOperator`） |
| 自分のロール変更 | **禁止**（`validateNotSelfOperator`）。オーナー譲渡は `transferGroupOwnership`（#222） |
| 自分へのオーナー譲渡 | **禁止**（`validateNotSelfOperator`） |

## 4. 最後の owner 保護（Phase1/Phase2 共通）

| ルール | Phase1 実装 | Phase2 実装 |
| --- | --- | --- |
| owner ロールの解除禁止 | `validateRemovableGroupMemberRole` | 継続 |
| 最後の owner の降格禁止 | — | `by_group_id_and_role` + `.take(2)` を使う `assertAnotherGroupOwnerRemains`（#223, #472） |
| オーナー譲渡時の同時更新 | — | `transferGroupOwnership`（#222）。譲渡先を `owner` にしてから譲渡元を `member` に降格 |

## 5. 後続 Issue 実装チェックリスト

新しい管理 mutation / UI を追加するときは、以下をすべて確認する。

### Convex

- [ ] 未認証ユーザーを拒否している
- [ ] `requireGroupOwner` または同等の owner 検証がある
- [ ] ID や `groupId` で受け取った対象が active group に属することを、usecase で検証している（`validateActiveGroupScope`、メンバーなら `ctx.groupId` での所属の検索）
- [ ] `validate*` の結果の `success` を確認し、失敗時に例外を投げている
- [ ] 危険操作は対象ロール・自己操作・最後の owner を検証している
- [ ] 1.3 の共通文言を使っている（または同等の明確な日本語）
- [ ] unit test で `member` の直接呼び出し拒否と、usecase の各検証による拒否を、handler 経由で検証している
- [ ] 該当する場合、影響を受けたメンバーへ `group_*` テンプレートのメール通知を enqueue している

### UI

- [ ] owner 以外に管理 UI を出していない
- [ ] 危険操作に確認ダイアログがある
- [ ] 失敗時に `getConvexErrorMessage` で表示している
- [ ] 「グループから外す」と「ユーザー削除」を混同する文言がない

## 6. 参照実装

| 機能 | Convex | UI |
| --- | --- | --- |
| メンバー解除 | `removeMember` + `requireGroupOwner` + usecase の検証 | `GroupSettingsPanel` + 確認ダイアログ |
| ロール変更 | `changeMemberRole` + `requireGroupOwner` + usecase の検証 | `GroupMemberList` + 確認ダイアログ |
| オーナー権限譲渡 | `transferGroupOwnership` + `requireGroupOwner` + usecase の検証 | `GroupSettingsPanel` 危険な操作 + 確認ダイアログ |
| グループ削除 | `requestGroupDeletion` + `requireGroupOwner` + 物理削除ジョブ | `GroupDangerZone` 危険な操作 + 確認ダイアログ |
| メンバー招待 | `inviteMember` action + `requireInvitationGroup` + 予約・確定 mutation での再検証 | `GroupSettingsPanel` 招待フォーム |
