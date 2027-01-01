# グループ管理の権限モデル

このドキュメントは、`owner` / `member` の権限差、危険操作の扱いを定義する正本である。

## 1. 目的

- `owner` と `member` の権限差を一貫した表で整理する
- 「グループから外す」と「Clerk ユーザー削除」を混同しない
- UI 非表示だけに頼らず、Convex mutation 側で権限検証する方針を明記する
- 最後の `owner` を守る考え方を全体で共有する

## 2. 用語

| 用語 | 意味 |
| --- | --- |
| グループ管理 | 家族グループ単位の設定・メンバー・招待の運用。アプリ全体の管理者機能ではない |
| `owner` | グループ内の管理権限を持つロール。管理操作は原則 `owner` のみ |
| `member` | グループに所属する一般メンバー。家計データの閲覧・入力はできるが管理操作はできない |
| active group | `users.activeGroupId` で示す、現在操作対象のグループ |
| グループから外す | `groupMembers` から対象ユーザーの所属行を削除する操作。Clerk アカウントは削除しない |
| Clerk ユーザー削除 | Clerk 上の認証アカウント自体を削除する破壊的操作。グループ所属解除とは別物 |
| 危険操作 | 誤操作や権限昇格でデータ喪失・運用不能につながる管理操作 |

## 3. スコープの原則

### 3.3 認可の正本

- グループ所属とロールの正本は `groupMembers` テーブル
- Clerk invitation は招待URLの発行とサインアップ導線に使う。招待メールはResendから送る。所属の正本ではない
- 家計データの認可は `groupId` と `groupMembers` で行う（`docs/technical-design.md` 6.1 参照）

## 4. 権限モデル（owner / member）

### 4.1 ロール定義

| ロール | 説明 | 付与タイミング |
| --- | --- | --- |
| `owner` | グループの管理責任者。管理操作の実行者 | グループ作成時に作成者へ付与 |
| `member` | グループ参加者。家計データの利用者 | 招待受け入れ時、またはオーナーによる追加時 |

複数の owner を許容する。降格は、降格後も 1 人以上の owner が残る場合だけ可能とする。

### 4.2 操作別権限マトリクス

| 操作カテゴリ | `owner` | `member` | 備考 |
| --- | --- | --- | --- |
| グループ情報の閲覧（名前、メンバー数） | 可 | 可 | 管理画面の詳細は owner 中心に整理 |
| メンバー一覧の閲覧 | 可 | 可 | 管理画面向け表示は owner 向けに整備 |
| pending 招待一覧の閲覧 | 可 | 不可 | mutation でも拒否 |
| グループ名変更 | 可 | 不可 | |
| メンバー招待（Clerk invitation + Resend） | 可 | 不可 | `inviteMember`。Clerkのメール送信は使わず、`group_invitation` ジョブからSuzumemoの文面で送る |
| pending 招待取り消し | 可 | 不可 | |
| メンバーのグループ解除 | 可 | 不可 | 対象は `member` のみ（後述）。`group_membership_removed` メール通知を送信 |
| active group の切り替え | 可 | 可 | 自分が所属するグループに限る |
| 家計データの閲覧・入力 | 可 | 可 | 管理権限とは独立 |
| オーナー権限譲渡 | 可（`member` へ） | 不可 | 譲渡元は `member` に降格。`changeMemberRole` とは別 mutation。`group_ownership_received` / `group_ownership_transferred` メール通知を送信 |
| ロール変更 | 可（自グループ・他メンバー） | 不可 | 自分自身は不可。最後の owner 降格不可。`group_role_changed` メール通知を送信 |
| グループ削除 | 可（`owner` のみ） | 不可 | 物理削除ジョブ。家計データ・所属・招待・グループ管理操作ログを削除し、Clerk / `users` は残す。通知対象メンバーには開始・完了メールを enqueue（メール未保持時は送信しない） |
| Clerk ユーザー削除（セルフサービス退会） | 不可 | 不可 | group admin からは削除不可。ユーザー本人のみが `/settings/account/delete` から実行する |
| アプリ全体管理者操作 | 不可 | 不可 | システム管理者機能（`/admin`）で提供する。`docs/system-admin-authorization.md` |

支出一括カテゴリ変更・削除は `spending_bulk_category_changed` / `spending_bulk_deleted` を監査ログに記録する。記録はメンバーも可、閲覧は owner のみ。金額・店名は残さない。

### 4.3 member に許可しない理由

`member` は家計データの共同利用者であり、グループ構成の変更権限は持たない。
招待の取り消しや他メンバーの除外は、誤操作・嫌がらせ・データアクセス喪失につながるため、
`owner` のみに限定する。

## 5. 管理操作の実装方針

### 5.1 共通実装方針

実装パターンとチェックリストの正本は `docs/group-admin-guards.md` を参照する。

- UI でボタンを隠すだけでは完了としない。mutation 直呼びでも拒否する
- 操作対象は **呼び出し元の active group** に限定する。他グループの ID を渡しても拒否する
- エラーメッセージはユーザーが次の行動を取れる文言にする（例: 「グループオーナーのみ実行できます」）
- 確認ダイアログが必須の操作は `docs/group-admin-guards.md` 2.1節を正本とする

## 6. 危険な管理操作

ロール変更・オーナー権限譲渡は権限昇格・最後の owner 喪失のリスクがある。グループ削除は家計データ・所属を一括で失う。
Clerk アカウントの削除は認証基盤の破壊的操作のため、本人だけが行う。group admin から他ユーザーの Clerk アカウントを削除する機能は提供しない。

### 6.1 オーナー権限譲渡

`transferGroupOwnership` mutation と危険な操作 UI で提供する。`changeMemberRole` とは責務を分離する。

| ルール | 内容 |
| --- | --- |
| 実行権限 | `owner` のみ（`requireGroupOwner`） |
| 譲渡先 | 同一 active group の `member` ロールのみ。`owner` への昇格は `changeMemberRole` を使う |
| pending 招待 | `groupMembers` に存在しないため譲渡不可 |
| 譲渡後の旧 owner | **`member` に降格**（共同 owner 化は譲渡では行わない） |
| 更新順序 | 譲渡先を `owner` に昇格してから、譲渡元を `member` に降格（最後の owner 不在を避ける） |
| 監査ログ | `owner_transferred` を記録 |
| 通知 | 譲渡先へ `group_ownership_received`、譲渡元へ `group_ownership_transferred` のメール通知を送信する |
| 確認 UI | 現在の owner / 譲渡先 / 譲渡後の旧 owner role を確認ダイアログで表示 |

### 6.2 グループ削除

`requestGroupDeletion` mutation と危険な操作 UI で提供する。グループと紐づく Convex データをバックグラウンドジョブで物理削除する。

| ルール | 内容 |
| --- | --- |
| 実行権限 | `owner` のみ（`requireGroupOwner`） |
| 削除方式 | 削除リクエストを受け付けると `groupDeletionJobs` を作成し、バックグラウンド worker が順次物理削除する。purge 対象テーブルと削除順の正本は `lib/domain/groupDeletion/stages.ts` の `GROUP_DELETION_PURGE_STAGES` を参照し、この文書には一覧を複製しない（`sourceDocuments` は添付画像ストレージを含めて削除）。`groups` 本体は purge 後の `finalSweep` で削除する |
| 削除しない | `users`, Clerk アカウント |
| activeGroupId | 削除依頼者と、削除対象を active にしていたメンバーの `activeGroupId` を解除する。別グループの自動選択は行わない |
| 監査ログ | 当該グループの `managementAuditLogs` は purge 対象で、削除件数はジョブへ記録する。現行の削除経路では `group_deleted` の監査ログを作成せず、同名の完了メールテンプレートを使う |
| 通知 | 削除前にメンバーを通知先として snapshot し、開始メール `group_deletion_started` を enqueue。削除後に完了メール `group_deleted` を enqueue する（メール未保持時は送信しない） |
| ジョブ管理 | `groupDeletionJobs` が削除進行状況を、`groupDeletionNotificationRecipients` がメンバーへの通知状態を管理する。通知処理完了後に受信者レコードは削除する |
| 確認 UI | 対象グループ名、削除対象データの影響範囲（件数付き）、完全削除・復旧不可の警告、Clerk/ユーザー非削除の注記、確認用グループ名入力 |
| 確認中の切り替え | ダイアログを開いた後に active group が別のグループへ変わったら、どのグループも削除せずにダイアログを閉じ、理由を表示する。active group が無くなった場合は、理由を出さずに閉じる。サーバーは `expectedGroupId`（開いた時点のグループID）との不一致を拒否する |
| 成功後遷移 | 他に所属グループがあれば `/group/select`、なければ `/group/setup` |

## 7. 重要な境界

### 7.1 グループから外す ≠ Clerk ユーザー削除

| 観点 | グループから外す | Clerk ユーザー削除（セルフサービス退会） |
| --- | --- | --- |
| 変更対象 | `groupMembers` の 1 行 | Clerk 上のユーザーアカウント |
| 他グループへの所属 | 残る | アカウントごと失効 |
| 再参加 | 再招待で可能 | アカウント復旧は別フロー |
| 家計データ | グループデータは残る | 他のメンバーが残るグループのデータは残る。用途の無い識別子は残さず、家計データの作成者は消し、本人宛ての招待は削除し、本人が送った招待の送信者は匿名にする。監査ログの識別子は、操作の証跡なので残す |
| 現行実装 | `removeMember` | `/settings/account/delete`。group admin からの削除は提供しない |

`removeMember` は **対象ユーザーの `users` レコードや Clerk アカウントを削除しない**。
ドキュメント・UI・エラーメッセージでも「ユーザー削除」と表現しない。

### 7.1.1 メール招待の有効状態（グループ×メール）

| 状態 | ルール |
| --- | --- |
| 有効な pending | グループ×メールあたり実質 1 件。再送時は古い pending を `revoked` にしてから新規作成する |
| 一覧表示 | `listPendingGroupInvitations` は同一メール（Gmail alias 含む）を最新 1 件にまとめて返す |
| 受け入れ | `groups.clerkInvitations.acceptInvitation` が `acceptGroupInvitationForVerifiedEmails` で受け入れた後、同一メールの他 pending も `revoked` にする |
| メンバー解除 | `removeMember` 時に対象メールの pending と、所属外となった accepted を `revoked` にする |
| 有効期限 | 作成から 7 日間（`GROUP_INVITATION_EXPIRY_MS`、`now >= createdAt + 7日` で期限切れ）。期限切れの `pending` 招待は `previewInvitation` / `acceptInvitation` の前段で `settleGroupInvitationExpiry` が遅延的に `expired` へ確定し、本体 mutation で拒否する（`settleGroupInvitationExpiry` 時点では期限前で、直後の本体 mutation 判定時に境界を跨いで期限切れとなった場合は、本体が `GROUP_INVITATION_EXPIRED_ERROR` で拒否する一方、DB上の状態は次回の `settleGroupInvitationExpiry` 呼び出しまで `pending` のまま残る） |
| 再参加 | 上記により削除済みメンバーへ再招待可能 |

pending 取り消しは、一覧行の `_id` ではなく **メール単位で同一メールの pending をまとめて無効化** する実装を前提とする（表示は dedupe 済みのため）。

### 7.1.2 招待・グループ作成の上限（濫用対策）

認証済みユーザーが招待メール（Resend送信）を大量送信したり、`groupInvitations` を無制限に増やしたりできないよう、次の決定的な上限をサーバー側で課す。Clerk 呼び出しより前に判定し、超過時は `ConvexError` で拒否する。

| 項目 | 上限 | 定数 | 備考 |
| --- | --- | --- | --- |
| 1 グループの pending 招待 | 20 件 | `MAX_PENDING_GROUP_INVITATIONS` | 同一メールへの再招待は旧 pending を `revoked` にしてから数えるため、上限到達時も可能。取り消し・承諾で枠が空く |
| 1 ユーザーが owner のグループ数 | 10 個 | `MAX_OWNED_GROUPS_PER_USER` | `member` として参加しているだけのグループは数えない。`assertOwnedGroupLimit` が `groupMembers` の `by_user_id_and_role` インデックスで owner 行だけを上限件数まで読んで判定する。`createGroup`・owner への昇格（`changeMemberRole`）・グループ owner によるオーナー譲渡に適用 |
| 招待メールアドレス長 | 254 文字 | `MAX_EMAIL_LENGTH` | ローカル部は 64 文字まで |
| 招待メールアドレス形式 | `@` が 1 つ、空白なし、ドメインは 2 ラベル以上 | `validateInvitationEmail` | `inviteMember` は DB 予約・Clerk 呼び出しより前に検証 |

**owner 数上限の適用範囲**: 上限はグループ作成、グループ owner による owner への昇格（`changeMemberRole`）、グループ owner によるオーナー譲渡（`transferGroupOwnership`）にだけ適用する。システム管理者のロール操作（`change_role` / `transfer_owner`、`lib/usecase/systemAdmin/roleOperation.ts`）とオーナー不在グループの復旧（`lib/usecase/systemAdmin/ownerlessRecovery.ts`）は、監査ログを残す特権操作であるため意図的に対象外とする。

日次の送信回数など時間窓の上限は専用テーブルが必要なため未実装。Clerk 側のレート制限・Restricted sign-up 設定はオーナーが Clerk ダッシュボードで確認する。

### 7.2 UI 非表示だけに頼らない

管理操作は次の 2 層で守る。

1. **UI 層**: `member` には管理ボタン・導線を表示しない
2. **Convex 層**: mutation 入口で `groupMembers` のロールを検証し、`owner` でなければ `ConvexError` で拒否する

`member` が DevTools やクライアント改変で mutation を直接呼んでも、サーバー側で必ず失敗させる。

### 7.3 active group の境界

クライアントから直接呼び出す管理系の公開 mutation は次を満たすこと。

- 呼び出し元ユーザーが認証済みである
- 操作対象の `groupId` が、呼び出し元の active group と一致する
- 呼び出し元がその `groupId` の `groupMembers` に存在する

他グループのメンバー ID や招待トークンを渡しても操作できないようにする。

メール招待の action は開始時の active group を対象として固定する。予約と送信ジョブ登録後の確定では、それぞれ同じ mutation 内で認証主体、対象グループの存在・稼働状態、現在の owner 権限を確認する。途中で表示グループだけが切り替わっても保存先を変えない。

新しい招待の予約には `deliveryPending: true` を保存し、Clerk invitationの作成とResend送信ジョブの登録が同じmutationで確定するまでプレビュー・受諾を許可しない。確定前に権限を失った場合は予約を補償削除し、作成済み Clerk 招待の取消を試みる。外部取消に失敗しても未確定の招待からグループへ参加できない。既存データの互換性のため、このフィールドを持たない従来の招待は既存の受諾ルールを維持する。

## 8. 最後の owner を守る方針

グループに `owner` が 0 人になる状態は **禁止** する。
オーナー不在のグループは招待・設定・危険操作の責任主体がなくなるため。

### 8.1 守るルール

| ルール | 内容 |
| --- | --- |
| owner は自分自身をグループから外せない | 自己 `removeMember` 禁止（`removeMemberHandler`） |
| owner ロールのメンバーはグループ解除の対象にしない | 対象は `member` のみ（UI + `validateRemovableGroupMemberRole`） |
| グループ作成時に作成者を `owner` として追加 | 初期 owner を必ず 1 人確保（`createGroup`） |
| 最後の owner の降格禁止 | `owner` → `member` で owner が 0 人になる変更を拒否（`assertAnotherGroupOwnerRemains`） |
| 最後の owner のグループ解除禁止 | owner が 1 人のとき、その人を外す操作を拒否 |
| オーナー譲渡時の受け渡し | 譲渡先を `owner` に昇格し、譲渡元を `member` に降格（同一 mutation。`transferGroupOwnership`） |
| グループ削除時の owner 確認 | 削除実行前に owner であることと不可逆性を確認 |

### 8.3 エラー方針

最後の owner を守る拒否は、HTTP 403 相当の業務エラーとして `ConvexError` で返す。
「最後のオーナーは変更できません」など、原因が分かる日本語メッセージを使う。
