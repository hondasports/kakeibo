# 認証ガード適用方針

このドキュメントは、kakeibo プロジェクト（UI ブランド名: Suzumemo）における Clerk + Convex 認証の適用方針を定義します。

## 全体方針

Clerk Restricted mode はアプリへの入口制限（招待制ユーザー管理）であり、
Convex データへの認可とは別の仕組みです。
ユーザー向けの保護された Convex API は `ctx.auth.getUserIdentity()` から主体を解決し、
未認証の家計データ取得・変更を拒否します。退会状態 query の明示的な例外、公開 API、内部関数は
それぞれの入口の契約に従います。

家計データの所有境界は **グループ（`groupId`）** です。ユーザーは `groupMembers` を通じて
1 つ以上のグループに所属し、`users.activeGroupId` で表示対象グループを選択します。

## Convex 側の認証・認可

### 基本ルール

| ルール           | 詳細                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------ |
| 認証確認         | ユーザー向けの保護された API は共通ヘルパー等を通じて `ctx.auth.getUserIdentity()` を確認する |
| 未認証拒否       | 保護された API は `identity === null` の場合に `ConvexError("Not authenticated")` をスローする |
| 認可キー         | `identity.tokenIdentifier` を優先する（`subject` は使わない）                              |
| userId の解決    | クライアント引数を信用せず、サーバー側で `identity.tokenIdentifier` から解決する         |
| データ所有境界   | receipt / category / weekSession / expenseEntry などの家計データは **`groupId`** で分離する |
| グループ所属確認 | 家計データへアクセスする query / mutation では `requireGroupMembership` 等で所属を確認する |

### 退会状態 query の例外

`convex/accountDeletion.ts` の `getMyAccountDeletionStatus` は、退会完了直後などの認証遷移中は
例外ではなく `null` を返します（`convex/accountDeletion.test.ts`）。未認証時にユーザーや
家計データを返すものではなく、家計データ API の認証・グループ所属確認を省略する根拠にはなりません。

### 本人再認証（strict）の判定

session token による本人再認証の判定条件はこの節を正本とする。退会開始とシステム管理書き込みは同じ判定を使い、
画面は Clerk の `useReverification` 経由で呼び、呼び出し直前に template無しの `getToken({ skipCache: true })` で
session token を取り直す。action はサーバー側で次をすべて満たす場合だけ操作の本体へ進む。

- Convex の認証 identity が存在する
- 受け取った token の署名と期限を `verifyToken` で検証できる（`CLERK_SECRET_KEY` が必要）
- token の `sid` が空でない文字列である。`sid` はsessionに紐づくclaimで、custom JWT template tokenには含められないため、template tokenを再認証済み操作に使えないようにする
- token の `iss` / `sub` が Convex identity の `issuer` / `subject` と一致する
- token の `iat` が有限数で存在し、`verifyToken` の許容する未来時刻（既定5秒）を超えていない
- token の `fva` が Clerk形式の長さ2の配列で、各要素が `-1` または0以上の有限数である
- `fva` にtoken発行後の経過時間を足した実効値が Clerk の `strict` 再認証要件を満たす

`fva` はtoken発行時点の経過分数なので、`max(0, now - iat)` を分へ換算して安全側に切り上げ、
`-1` 以外の要素へ足す。第二要素が `-1` 以外なら第二要素、なければ第一要素を使い、実効値が
10分未満のときだけ `strict` を満たす。10分ちょうどは許可しない。`iat` が許容範囲内の未来なら
発行後経過時間は0として扱う。

形式正しい `fva` が `strict` の要件を満たさない場合は `useReverification` が認識する `strict` の再認証ヒントを返す。
`fva` / `iat` / `sid` の欠落・形式不正、署名不正・期限切れ・主体または発行者の不一致・token検証不能は
再認証ヒントではなく操作ごとの再認証失敗応答で拒否し、詳細理由や token 自体をクライアントへ返さない。

`azp` は検証しない。`azp` は元のFrontend API requestのoriginであり、local・preview・production等の有効なoriginが
複数あるため、actionに単一の許可一覧を置かない。代わりに、Convex identityとの `iss` / `sub` 一致と、
sessionに紐づく `sid` を持つtokenの要求で、別主体・別発行者・sessionに紐づかないcustom JWT template tokenを拒否する。

判定ロジックの正本は `lib/domain/auth/reverification.ts`、token検証 port は
`lib/convex/auth/clerkSessionTokenVerifier.ts` とする。再認証レベルは呼び出し側が `strict` を明示し、
将来の `strict_mfa` はこの共通判定へレベル追加で対応する。

### 退会開始の本人再認証

退会開始は「本人再認証（strict）の判定」を使う。公開入口は `convex/accountDeletionActions.ts` の
`requestAccountDeletion` action で、判定を満たす場合だけ退会開始の internal mutation を呼ぶ。再認証失敗は
`ConvexError` の data `{ code: "ACCOUNT_DELETION_REAUTHENTICATION_FAILED" }` で拒否する。

退会開始 mutation 自体は internal であり、公開 mutation から退会を開始する経路は残さない。internal mutation には
tokenではなく Convex identity の `tokenIdentifier` / `subject` を渡す。既存要求の `retryAccountDeletion` は
この開始経路とは別に維持する。

### システム管理書き込みの strict 再認証

システム管理書き込みは「本人再認証（strict）の判定」を使う。対象は管理者付与・剥奪、
メンバーシップ操作、role変更・owner付替え、owner不在グループ復旧、削除ジョブ再開、通知設定更新、
サービス招待送信・取消・再送、pending招待取消である。公開入口は mutation ではなく action とし、
状態変更は対応する internal mutation だけが行う。旧公開 mutation は公開APIへ残さない。

action は共通入口で最初に Convex identity と active system admin 権限を確認し、次に共通の判定を行う。
action共通入口は `convex/systemAdminReverification.ts` とする。再認証ヒントを返す場合は、状態変更・監査ログ・通知・
Clerk招待の作成/取消などの外部副作用を一切行わない。再認証失敗は `ConvexError` の data
`{ code: "SYSTEM_ADMIN_REAUTHENTICATION_FAILED" }` で拒否する。招待系actionでも、この検証が完了する前に
Clerk API を呼ばない。

本人確認キャンセル、再確認未完了、token検証失敗では操作を実行済みにせず、画面は入力内容を保持したまま
再操作の案内を表示する。成功時だけ従来どおり状態を更新し、監査ログへ記録する。

### 共通ヘルパー

**認証（`convex/users/auth.ts`）**

```typescript
// 未認証時は ConvexError をスロー、認証時は tokenIdentifier を返す
export async function requireAuthenticatedUserId(ctx: AuthContext): Promise<string>
```

**ユーザー upsert（`convex/users/mutations.ts`）**

```typescript
// ログイン後に呼び出す mutation。users テーブルを upsert する
export const upsertUser = mutation({ args: {}, handler: async (ctx) => { ... } })
```

**グループ認可（`convex/groups/membership.ts` / `convex/groups/adminGuards.ts`）**

```typescript
// 認証済みユーザーの active group メンバーシップを取得。未所属なら throw
export async function requireGroupMembership(ctx): Promise<GroupMembership>

// active group のオーナー権限を要求
export async function requireGroupOwner(ctx): Promise<GroupMembership>

// 既知のロールがオーナーであることを要求
export function assertGroupOwnerRole(role): void
```

ID で受け取った対象が active group に属するかの確認など、操作対象ごとの検証は usecase で行う。手順は `docs/group-admin-guards.md` を正本とする。

### query / mutation での使用例

```typescript
import { requireGroupMembership } from "./groups/membership";

export const listExpenseEntries = query({
  args: {},
  handler: async (ctx) => {
    const { groupId } = await requireGroupMembership(ctx);
    return await ctx.db
      .query("expenseEntries")
      .withIndex("by_group_id_and_date", (q) => q.eq("groupId", groupId))
      .order("desc")
      .take(50);
  },
});
```

`receipts` テーブルも同様に `by_group_id_and_date` インデックスで `groupId` を絞り込む。
詳細は `docs/group-admin-permissions.md` を参照する。

### システム管理者の認可

システム管理者向け query / mutation は、通常ユーザー向けの認証ヘルパーに加えて
`requireSystemAdminActor` による active admin 確認を入口で実行する。`systemAdmins` の
active record だけを許可し、クライアント引数、Clerk metadata、メールアドレスを権限根拠にしない。

**現行コードでは `systemAdmins` テーブルと関連関数は実装済み**である。`/admin` UI と
管理 API（ユーザー・グループ検索、権限付与・剥奪、監査ログ、グループ復旧・削除など）も
実装済み。設計の正本は `docs/system-admin-authorization.md` を参照する。

この認可は家計データのグループ認可を置き換えない。

## フロントエンド側の認証ガード

### Provider 構成（`src/main.tsx`）

```
ClerkProvider
  └── ConvexProviderWithClerk   ← Clerk JWT を Convex リクエストに付与
        └── ThemeProvider
              └── App
```

`ConvexProviderWithClerk` が Clerk の JWT を自動的に Convex リクエストに付与します。

### 認証状態のチェック順序（`App.tsx`）

`/sso-callback` はClerkの認証コールバックとして直接処理する。公開パスと、認証対象パスに当たらない
未定義URLは認証前に `RouterProvider` へ渡し、公開ページや404を表示する。家計・設定・管理画面などの
認証対象パスは `AuthenticatedApp` で以下を順に確認する。認証対象パスの判定は
`src/features/app-shell/lib/publicPaths.ts` の `isAuthenticatedAppPath` で、完全一致のパス（`/guide` 等）と、
接頭辞で判定するパス（`/settings` 等）の配下が当たる。接頭辞の配下では未定義URLも認証の確認を通る。

1. `useAuth().isLoaded` が `false` → ローディング表示
2. `useAuth().isSignedIn` が `false` → サインイン画面（`SignedOutScreen`）
3. `useConvexAuth().isLoading` が `true` → ローディング表示
4. `useConvexAuth().isAuthenticated` が `false` → 接続エラー表示
5. `useInitializeUser` の `initializationError` が `true` → アカウント初期化失敗画面（`AccountInitializationFailureScreen`）。この状態の間は家計簿本体を描画しない。初回の upsert 実行中は `initializationError` が `false` のため家計簿本体が描画される
6. すべて通過 → `RouterProvider`（家計簿本体）

公開パスの定義は `src/features/app-shell/lib/publicPaths.ts` を参照する。

### グループルートガード（`src/router.tsx` の `GroupRouteGuard`）

認証済みユーザーが家計データ画面へ入る前に、グループ所属状態を確認する。

- グループ未所属 → `/group/setup` へリダイレクト
- 複数グループ所属かつ `activeGroupId` 未選択 → `/group/select` へリダイレクト
- アカウント削除中 → `/settings/account/delete/status` へリダイレクト

`/group/invitations/accept`、`/invitations/accept`、`/settings/account/delete/status`、`/group/delete/status/:jobId` は
`GroupRouteGuard` の外に置く。`/invitations/accept` は管理者がシステムへ招待した人の受け入れ画面で、
Clerkの招待ticketで登録したあと `/group/setup` へ進む。招待ページは未認証でも案内を表示するが、参加確定には認証と
本人の参加確認が必要である。削除状況も、ガードの外にあることを理由に他人のジョブを参照できるわけではない。

### useInitializeUser フック（`src/features/auth/hooks/useInitializeUser.ts`）

`AuthenticatedApp` 内で呼び出す。次の2つの処理を持ち、失敗時の扱いが異なる。

**ユーザー upsert（アカウント初期化）**

- Convex 認証が確立された直後（`isAuthenticated` が `true`）に `upsertUser` を呼び、users テーブルにレコードを作成・更新する。`useRef`（`hasInitialized`）により、実行中と成功後は再実行しない。失敗したときは `hasInitialized` を解除し、再実行を許す。
- 失敗すると `initializationError` が立ち、`App.tsx` はアカウント初期化失敗画面を表示する。この失敗状態の間だけ家計簿本体（`RouterProvider`）を描画しない。失敗は `console.error` にも記録する。
- 「もう一度試す」は `retryInitialization` を呼ぶ。`initializationError` を先に `false` に戻すため、失敗画面は閉じて家計簿本体が表示され、upsert は裏で再実行される。再実行も失敗すると `initializationError` が再び立ち、失敗画面へ戻る。実行中か成功済みのときは何もしない。
- タイマー等による自動の再試行はない。effect の依存配列は `[isAuthenticated, upsertUser, retryTick]` で、失敗後に再実行される契機は「もう一度試す」と、`isAuthenticated` が `false` から `true` に変わったとき（再サインインや Convex 認証の再確立）の2つ。いずれも失敗して `hasInitialized` が `false` のときにだけ実行される。

**カテゴリ seed（デフォルトカテゴリ）**

- 所属グループ（`getMyGroup`）が解決した後に、グループごとに1回 `seedDefaultCategories` を呼ぶ（`seededGroupIds` で `group._id` ごとに重複を防ぐ）。upsert の成否とは独立しており、upsert が失敗していても group が解決していれば実行される。
- seed の失敗は `console.error` に記録し、そのグループを未 seed に戻す。初期化失敗画面は出さず、アプリの利用も止めない。
- 再試行は、依存配列 `[group, isAuthenticated, seedDefaultCategories]` の値が変わって effect が再評価されたときに行う（`group` の参照が更新されたときや `isAuthenticated` が変わったとき）。タイマーによる定期再試行や、ボタンによる再試行はない。

## 環境変数

`CLERK_JWT_ISSUER_DOMAIN` など Convex / Clerk 関連の環境変数の設定方法は
`docs/environment-variables.md` を参照してください。

## 関連ファイル

| ファイル                                       | 役割                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `convex/auth.config.ts`                        | Convex の JWT issuer 設定（CLERK_JWT_ISSUER_DOMAIN を参照）        |
| `convex/schema.ts`                             | users / groupMembers / groups テーブル定義                         |
| `convex/users/auth.ts`                         | 認証ヘルパー（`requireAuthenticatedUserId` 等）                    |
| `convex/users/mutations.ts`                    | ユーザー向け mutation（`upsertUser` 等）                           |
| `convex/groups/membership.ts`                  | グループ所属確認（`requireGroupMembership` 等）                    |
| `convex/groups/adminGuards.ts`               | オーナー権限・最後の owner 保護                                    |
| `src/main.tsx`                                 | ClerkProvider + ConvexProviderWithClerk の Provider 構成           |
| `src/App.tsx`                                  | 認証状態ガード（AuthenticatedApp）、公開パス分岐、`/sso-callback`（`OAUTH_CALLBACK_PATH`）の Clerk コールバック処理 |
| `src/router.tsx`                               | ルーティングと `GroupRouteGuard`                                   |
| `src/features/app-shell/lib/publicPaths.ts`    | 公開パス定義と `shouldUseRouterBeforeAuth`                         |
| `src/features/auth/hooks/useInitializeUser.ts` | ログイン後の users upsert フック                                   |
| `convex/systemAdmins.ts`                         | システム管理者の認可と管理 API                                     |
| `src/features/system-admin`                      | `/admin` UI と `SystemAdminRouteGuard`                             |
