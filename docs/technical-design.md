# 軽く・サクッと記録できるWeb家計簿 技術設計

設計の判断・理由・制約を書く。ファイルや関数の一覧、テーブルの項目、index、引数と戻り値はコードを正本とし、ここには写さない。節番号は他の文書・コードから参照されるため、節を消しても詰めない。

## 1. 設計方針

本MVPは、ClerkのGoogleアカウント認証でユーザーを識別し、Convexで家計データを保存・同期するWebアプリとして実装する。

目的は、ユーザーがPCやスマートフォンから同じ家計データへアクセスし、思いついた時に軽く・サクッと支出や収入を記録し、週単位の振り返りも軽快に行えることを検証することである。

Honoは初期構成には含めない。Convexはquery、mutation、action、HTTP actionを持つため、MVPの通常CRUD、同期、サーバー側処理の多くをConvex側で扱える。

## 2. 推奨技術スタック

| 領域               | 採用                                  | 理由                                                                                                      |
| ------------------ | ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| フロントエンド     | Vite + React + TypeScript             | Convex Reactと相性がよく、SPAを軽く構築できるため                                                         |
| ルーティング       | React Router                          | 複数画面を明確に分けやすいため                                                                            |
| UIライブラリ       | MUI                                   | 利用実績が大きく、フォーム、テーブル、ダッシュボード系画面に強いため                                      |
| レイアウトCSS      | Tailwind CSS                          | 画面骨格、余白、レスポンシブ、表示切替を素早く実装するため。MUIコンポーネントの見た目制御には使いすぎない |
| 認証               | Clerk Google OAuth                    | Googleアカウントで素早く開始でき、Convex連携も用意されているため                                          |
| バックエンド/DB    | Convex                                | Reactから型安全にquery/mutationを呼べ、リアクティブ同期が標準で使えるため                                 |
| 入力バリデーション | 純粋 TypeScript の検証関数（`lib/domain/**`）+ Convex validators。メール payload のみ Valibot | 画面と Convex で同じ検証関数を共有でき、Convex 側は引数 validator と認可チェックで守れるため。Valibot はメールテンプレートの payload schema に限って使う |
| テスト             | Vitest + Testing Library + Playwright | ロジック、UI、主要フローを段階的に検証できるため                                                          |
| ホスティング       | Vercel                                | Vite SPAの配信、Preview/Production環境、MCP連携を単純に扱えるため                                         |

## 3. SupabaseではなくConvexを選ぶ理由

SupabaseはPostgres、SQL、RLS、分析、移行性が強い。一方で、このMVPでは複雑なSQL分析よりも、Reactからの軽快な同期、少ないバックエンド実装、型安全なquery/mutationの方が価値が高い。

Convexを選ぶ理由:

- Reactからquery/mutationを直接扱いやすい
- queryがリアクティブに更新され、複数端末同期の体験を作りやすい
- バックエンド関数をTypeScriptで書ける
- 通常CRUD、集計、CSV生成、将来の外部API連携をConvex内に集約しやすい
- MVP段階でAPIサーバー、ORM、SQL migration、RLS設計を減らせる

注意点:

- Postgres/SQLではないため、将来の高度な分析やSQL資産活用には向かない
- ベンダー依存はSupabaseより強くなりやすい
- 複雑なリレーショナル制約はアプリケーション側で設計する必要がある

## 4. Honoを使わない理由

HonoはCloudflare Workers上のAPIフレームワークとして優秀だが、Convex構成ではMVPに必須ではない。

Convexで担えること:

- 認証済みユーザーの確認
- DBの読み書き
- サーバー側のbusiness logic
- リアクティブなquery
- transactionとしてのmutation
- 外部API呼び出し用のaction
- webhookや独自HTTP endpoint用のHTTP action

Honoを追加すると、フロントエンド、Hono API、Convexの3層になり、MVPでは責務が増えすぎる。

### 4.1 Honoを後から検討する条件

- Convex以外の複数サービスをまとめるAPI Gatewayが必要
- Cloudflare Workers固有の機能を使いたい
- Workers KV、R2、Queues、Durable Objectsを中心にした処理が必要
- Convex外に置きたい公開APIが必要
- 既存のHono API資産と統合したい

## 5. アプリケーション構成

| 場所 | 役割 |
| --- | --- |
| `src/features/<feature>/` | 画面と機能（プレゼンテーション層） |
| `src/routing/` | E2E専用ルート |
| `convex/<domain>/` | Convexの公開API・internal関数の定義 |
| `lib/domain/<domain>/` | フロントエンドとConvexで共有する純粋なドメインルール |
| `lib/usecase/<domain>/` | 1操作1関数のユースケース |
| `lib/convex/<domain>/` | ポートのConvex実装と依存の組み立て |
| `lib/email/` | メールのproviderとtemplate定義 |
| `tests/workflow/` | CI workflow・デプロイ設定の検証 |

フロントエンドは **Feature-based Architecture** を採用する。各 feature は `src/features/<feature-name>/`
配下に置き、feature 内は **type-based**（`components/`、`hooks/`、`pages/`、`types/`、`utils/`）で整理する。
画面ルートは各 feature の `pages/` に置き、`router.tsx` から import する（import 方針は 5.1 節）。
横断的な UI は `features/ui/`、週ナビ・日付は `features/week/`、アプリシェル・公開ページは
`features/app-shell/`、認証ユーティリティは `features/auth/lib/` に置く。純粋なドメイン検証は `lib/domain/<domain>/`（5.3）に置く。feature 固有の入力検証は、その feature の `validation/`・`hooks/`・`lib/` のいずれかに置き（現状は `expense-entry/validation/` のほか `hooks/`・`lib/` にもある）、feature 外から使うものは `index.ts` 経由で import する。

`theme.ts` と `designTokens.ts` は MUI theme / sx 用の横断定義として `src/` 直下に置く。
画像リサイズ等、複数 feature から使う純粋関数は `src/utils/` に置く（例: `imageDataUrl.ts`）。
複数 feature 間で受け渡す型（ある feature の画面部品へ渡す表示用データ型等）は `src/types/` に置く
（例: `aiExpenseQueue.ts`）。複数 feature が共通して使う component・型・util の集合は、共有用の
feature（例: `summary-shared`、`receipt-review`）へ分離し、特定の表示 feature（`weekly-summary` 等）
からの横断 import を許さない。共有 feature は barrel（`index.ts`）を持たず、中身のファイルを
直接 import する。

### 5.1 feature 間の import 方針

- **エントリポイント**（`router.tsx`、`App.tsx`、`main.tsx`）から feature を参照するときは、必ず
  `features/<name>/index.ts`（barrel）経由にする。ただし `router.tsx` では、lazy load する page を
  code splitting のため `features/<name>/pages/<PageFile>` から直接 import し、barrel に公開して
  いない page（現状 `LineLinkCallbackPage`）も直接 import している。
- **feature 同士**の参照も barrel 経由とする（例: `import { WeekNavigator } from "../../week"`）。
  feature 内のファイルパス（`../../week/components/...`）への直接 import は避ける。
  ただし barrel を持たない共有 feature（`summary-shared`、`receipt-review`）は、中身の
  ファイルを直接 import する。
- **feature 内**では相対パス（`../components/`、`../hooks/` 等）を使う。
- **同一 feature 内**で barrel（`index.ts`）を経由して自分自身を import しない。
  共有 lib は `../lib/<module>` のように直接 import する（循環参照防止）。
- テスト以外のファイルがこの方針に沿うことは `src/featureImportBoundary.test.ts` が検査する。
  barrel に無いものを別 feature から使うときは、直接 import せず barrel に export を足す。

feature 間の import に循環を作らない（同じテストが検査する）。履歴ナビは `summary-shared`、公開状態画面のfeature側APIは `app-shell`、状態画面レイアウトとブランド・ナビ共通部品は `ui` に置く。

`/categories` は互換のため残したパスで、`SettingsPage` を表示する。

### 5.2 Convex モジュール分割方針

- **公開 API**（`query` / `mutation` / `action` / `internal*`）は、新しく作るものは `convex/<domain>/` に置く。
  既存モジュールの一部は `convex/` 直下にある。`convex/<domain>/` へ移すと `api.<module>.<function>` のパスが変わり
  既存クライアント・`internal.*` 参照と互換しなくなるため、直下の既存モジュールは移動せず維持する。
- **Convex 側の純粋ヘルパー**（repository・handler・外部 API 呼び出し本体・登録ロジック等）は `lib/convex/<domain>/` に置き、`convex/` から import する。純粋なドメインルール（値の検証・集計の規則等）は 5.3 の `lib/domain/<domain>/` に置く。
  `convex/` 配下の `.ts` は Convex が `api.d.ts` に載せるため、ヘルパーを増やしすぎると型推論が深くなりビルドが失敗しうる。
- **HTTP** は `convex/http.ts` が router のみを担当し、E2E 用 handler は `convex/e2eHttp/` に分離する。

### 5.3 ドメインレイヤー（DDD）

ドメイン駆動設計に基づき、フロントエンド・バックエンド双方で使える **純粋なドメインルール** は `lib/domain/<domain>/` に配置する。

- `lib/domain/<domain>/` には、値オブジェクト・ドメイン型・純粋バリデーション・ドメインサービスを置く。
- `convex/<domain>/lib/` は `lib/domain/<domain>/` を利用した **Convex アダプタ** と位置づけ、UI から直接 import しない。
- `src/features/<feature>/` はプレゼンテーション層とし、ドメインルールが必要な場合は `lib/domain/<domain>/` を経由して利用する。

例として `lib/domain/groups/groupName.ts` ではグループ名の最大長・trim・空文字/超過判定を行い、
`convex/groups/lib/groupName.ts` はそれを `ConvexError` でラップして利用する。
同様に `lib/domain/groups/role.ts` は `GroupRole` 型とロールラベル関数を提供し、
フロントエンド・バックエンドの重複を解消する。

#### 5.3.1 4層の分け方

Convex側の処理は次の4層に分ける。

| 層 | 配置 | 役割 |
| --- | --- | --- |
| ドメイン | `lib/domain/<domain>/` | 値の検証、所有権・状態遷移の判定、計画の算出、ポート（interface）。Convex の generated 型に依存しない（ID は `string`） |
| ユースケース | `lib/usecase/<domain>/` | 1 操作 1 関数。ポート経由で永続化し、`ConvexError` への変換を担う（一部はインフラで変換する） |
| インフラ | `lib/convex/<domain>/` | ポートの Convex 実装、依存の組み立て |
| プレゼンテーション | `convex/<domain>/` | endpoint 定義、引数 validator、認証・認可の境界。新しく作るものは `ctx.db` / `ctx.scheduler` を直接使わない（既存の internal 関数等には例外がある） |

`lib/domain` から `convex` への逆依存は `lib/domain/dependencyDirection.test.ts` が検査する。

ドメインの書き方:

- 集約 class を使うのは `ExpenseEntry` / `Receipt` / `SourceDocument` / `AiExpenseDraft`。それ以外は、フィールド型 + 純粋関数 + ポートで書く。
- エンティティは構築時に不変条件を確定する。`fromPersisted` は永続化済みドキュメントの復元専用で、再検証しない。
- 複数テーブルにまたがる永続化は、ドメインが定義するポート（ワークフローサービス）として宣言し、インフラで実装する。
- QueryCtx は書き込み不可のため、読み取りポートと書き込みポートを分ける。

変更するときに守ること:

- endpoint 名・引数・戻り値・エラー文言は、既存クライアントとテストが依存するため維持する。メール通知の dedupe キーと監査ログのフィールドも同じ。
- `requireGroupMembership` 等の `convex/groups/membership.ts` の関数は複数ドメインが使う共有の認可境界なので、関数名・シグネチャ・エラー文言を変えない。
- 新旧データの結合では、日付・金額・名称から同一明細を推測して重複排除しない（`lib/domain/expenseSearch/searchEntries.ts`）。
- レビュー明細の置換は、Database I/O を減らすため差分更新とし、明細の `_id` を保つ。
- レシート抽出のモデルと reasoning 設定は `lib/domain/receiptImageExtraction/extractionRequest.ts` の定数で一元管理し、環境変数では切り替えない。
- メール送信の provider は `APP_ENV` で決める。未設定・不正値では送信せず失敗させる（`lib/convex/email/emailProvider.ts`）。

層に分けない対象: E2E 専用の fixture・endpoint と、`convex/receipts/crud.ts` の `deleteReceiptsByUser`（E2E 用の走査処理）。

退会が Clerk ユーザー削除後に失敗すると、本人は認証できず再試行できない。そのため cron が自動で再開する。対象・期限・件数と理由は `lib/usecase/accountDeletion/recoverStrandedAccountDeletions.ts` のコメントを正本とする。期限（14日）を過ぎたものは自動復旧せず、運用者向けのエラーログ（`Account deletion recovery abandoned`）を出し続けるので、運用者が対応する。

### 5.4 feature 内 utils と Convex API 参照の配置契約

`src/features/<feature>/utils/` には、その feature の component / hook / page
だけが使う **プレゼンテーション層の純粋関数**（ViewModel 生成・表示整形・UI 状態導出）だけを置く。

- ドメインルール（バリデーション、税・金額計算、ユーザー向け業務メッセージ等の業務判断）は
  `lib/domain/<domain>/` に置く。feature 内 utils が `lib/domain` の関数を
  **改名して転送するだけのラッパー・re-export は作らない**。呼び出し側が
  `lib/domain` を直接 import する。ドメイン関数と feature 固有の整形を合成する
  実処理を持つ層は utils に置いてよい。
- 複数 feature から使う純粋関数は `src/utils/`、ドメインルールとして共有するものは
  `lib/domain/<domain>/` に置く。
- API データから component props への変換・表示専用の導出（ViewModel）は
  feature 内 utils の正当な置き場所とする。
- feature はユーザー向けの機能単位で切る。内部のサブ領域が独立した機能として
  成立するほど育った場合は、別 feature へ分離してよい（feature の巨大化を
  1 つのディレクトリで吸収しない）。

Convex API の参照は `convex/_generated/api.js` の `api` を直接使う
（`useQuery(api.users.queries.getUserProfile)`）。`api.x.y` を返すだけの
間接層は設けず、旧 repositories 層は廃止済みであり `api` を直接参照する。
単体テストの mock 境界は `convex/_generated/api.js` であり、`vi.mock` で
`api` ツリーを差し替える。

### 5.5 スタイリング責務

MUIとTailwind CSSは併用するが、責務を分ける。

| 対象         | 担当                                                                       |
| ------------ | -------------------------------------------------------------------------- |
| MUI theme    | 色、Typography、角丸、影、コンポーネント標準スタイル                       |
| MUI `sx`     | MUIコンポーネント単位の微調整、状態依存、theme参照が必要なスタイル         |
| MUI `styled` | 再利用する独自コンポーネントや複雑なスタイル                               |
| Tailwind CSS | ページ全体のflex/grid、gap、padding、responsive、表示/非表示、外側ラッパー |

Tailwind CSSはレイアウト用途に限定する。`Button`、`TextField`、`Chip`、`Alert`、`Snackbar`、`Table` などのMUIコンポーネントの色、サイズ、角丸、状態表現はMUI themeを正とする。

MUIコンポーネント内部をTailwind CSSで深く上書きしない。必要な場合は、まずMUI theme、`sx`、`slotProps`、`styled` の順で検討する。

## 6. 認証設計

Clerkを認証プロバイダーとして使い、Googleアカウント認証のみをMVP対象にする。

Convexとは `ConvexProviderWithClerk` で連携する。`ClerkProvider` の内側に
`ConvexProviderWithClerk` を置き、`useAuth` を渡してConvexへClerkの認証トークンを
送る。フロントエンドでは、Clerkログイン済みであってもConvex側の認証が完了するまで
家計簿画面を表示しない。

Convex functionでは必ず `ctx.auth.getUserIdentity()` を使ってユーザーを確認する。
未認証の場合は処理を拒否し、公開query/mutation/actionではクライアントから渡された
`userId` を認可判断に使わない。

ユーザー識別子は、Clerkの素のuser idではなく、Convex `UserIdentity` の
`tokenIdentifier` を正とする。`userId` は users と groupMembers の識別に使い、
家計データの認可は `groupId` を基準に行う。receipt、category、weekSession などの
家計データは `groupId` で絞り込み、ID指定で更新または削除する場合も、取得した
ドキュメントの `groupId` と認証ユーザーの所属グループが一致することを確認する。

`users` テーブルはClerkプロフィールのキャッシュまたはアプリ内表示名の保存が必要に
なった場合に使う。MVPの認可は `users` テーブルの存在に依存せず、
`ctx.auth.getUserIdentity()` の結果を基準に行う。

### 6.1 家族グループ公開方針

MVP時点の共有単位は家族グループとする。1ユーザーは複数グループに所属でき、現在操作
対象のグループは `users.activeGroupId` で保持する。グループ未所属のユーザーはログイン後に
グループ作成画面へ誘導し、複数グループに所属しているが activeGroupId が未設定のユーザーは
グループ選択画面へ誘導する。Clerk Allowlistは本番利用で有料機能になるため、Clerk Restricted
mode と invitation を入口制限として採用する。

- Clerk DashboardでRestricted modeを有効化する
- 家族グループのオーナーは設定画面からClerk invitationを作成し、返された招待URLをResendからのメールでメンバーへ送る
- 招待リンクにはアプリ側の招待トークンを含め、受け入れ時に `groupMembers` へ追加する
- 誰でもGoogleログインまたはサインアップできる状態にはしない
- invitation対象メールはアプリコード、Git管理ファイル、環境変数に持たせない
- Restricted modeはアプリ入口の制限であり、Convexデータ認可の代替にはしない
- データ認可は `groupId` と `groupMembers` で行い、オーナー/メンバーの2段階権限を使う

### 6.2 認証テスト方針

Convex関数を実装する時点で、未認証の場合に拒否されること、認証済みの場合に
自分の所属グループのデータだけを扱うことをテストする。所有者チェックが必要な更新・削除は、
他グループのドキュメントIDを渡しても拒否されることを確認する。

### 6.3 グループ運用手順

管理機能 Phase1/Phase2 の境界、`owner` / `member` の権限差、危険操作の扱いは
`docs/group-admin-permissions.md` を正本とする。本節は運用フローの概要のみ記載する。

グループ所属の正本は `groupMembers` テーブルとする。Clerk invitation は
招待メール送信とサインアップ/サインイン導線に使い、誰がどのグループに所属するかは
アプリ側の `groupMembers` で管理する。

運用の流れは次のとおり。

1. オーナーが `/group/setup` で家族グループを新規作成する。
2. グループ作成時に、作成者は `groupMembers` へ `owner` として追加される。
3. オーナーは `/settings` の「グループ管理」で対象メールアドレスを入力し、Clerk invitationを作成する。Clerk自体のメール送信は使わず、返された招待URLをSuzumemoの文面でResendから送る。
4. 招待リンクには `/group/invitations/accept?token=...` への戻り先を設定する。
5. 招待されたユーザーがリンクから認証を完了すると、アプリは招待トークンとメール一致を読み取り専用で検証し、招待先グループと表示対象の切替影響を確認画面に表示する。URLを開くだけでは所属・表示対象を更新しない。
6. 本人が「招待を受け入れて参加する」を操作すると、再検証後に `groupMembers` へ `member` として追加し、`users.activeGroupId` を設定する。既存の所属とロールは維持する。別のactive groupを置き換える場合は切替への個別同意を要求し、確認時からactive groupが変わっていれば再確認を求める。Clerk ticket経由でも認証後にこの確認を行う。
7. 複数グループに所属しているユーザーは `/group/select` または設定画面から表示対象グループを切り替える。
8. メンバーを外す場合は、オーナーが `/settings` からそのユーザーを削除する。
9. 削除対象ユーザーの activeGroupId が削除されたグループだった場合、残りの所属グループへ切り替える。
10. メンバーのグループ解除、ロール変更、オーナー権限譲渡、グループ削除の実行時には、影響を受けたメンバーへメール通知を送信する。

この運用では、次の制約を前提にする。

- 1ユーザーは同時に複数グループへ所属できる。
- 招待受諾はトークンと、Clerk APIで `verified` と確認できた認証ユーザーのメールだけを照合して所属を追加する。JWT identity のメールは検証状態を表さないため受諾候補に使わず、Clerk照会に失敗した場合は受諾・previewを拒否する。
- 招待の有効期限は作成（`createdAt`）から7日間で、案内メールの「有効期限は7日間です」と一致させる。ちょうど7日の境界は期限切れとする。期限切れの判定は受諾・preview のたびに行い、pending のまま期限を過ぎた招待は `expired` へ遷移させる遅延更新とする（期限管理のバッチ処理は持たない）。遅延更新は専用の `settleGroupInvitationExpiry` mutation が担い、action は本体の preview/accept を呼ぶ前にこれを呼んで状態を確定させる。本体の mutation で patch してから例外を返すと rollback で確定が取り消され招待が pending のまま残り続けるため、この分離が必要である。期限切れ招待の受諾・preview は「招待の有効期限が切れています。招待者に再送を依頼してください」を返す。
- `setActiveGroup` は、ログイン中ユーザーが所属しているグループだけを active にできる。
- `removeMember` はユーザー本人の `users` レコードや Clerk アカウントは削除しない。
- `requestGroupDeletion` はjob作成、`groups.status = deleting`、依頼者の`activeGroupId`解除を同一transactionで行い、bounded workerへ委譲する。Clerk アカウントや`users`レコードは削除しない（#224）。
- owner削除のworkerは`recipientSnapshot → startedEnqueue → purge registry → finalSweep → completedEnqueue → recipientCleanup`の順で進める。`finalSweep`でpurge registryの対象データが残っていれば、最初に残っているpurge stageへ戻して再実行する。通知はbusiness keyでdedupeし、全recipientのenqueue/skipとcleanup完了後だけjobを`completed`にする。
- deleting groupは通常のmembership解決と招待受諾から除外し、background処理も結果保存transactionでgroup lifecycleを再確認する。
- `transferGroupOwnership` と `requestGroupDeletion` は owner のみが UI と mutation から実行できる。
- グループ未所属または activeGroupId 未選択のユーザーは、設定や家計データへ進めない。

### 6.4 システム管理者の認可

システム管理者権限は `groupMembers.role` や Clerk metadata から分離し、Convex の
`systemAdmins` を正本とする。全管理 API は `requireSystemAdminActor` による
active admin 確認を入口または公開actionの事前認可で実行し、active record が確認できない場合は
fail closed にする。

システム管理者は管理情報だけを扱い、家計データのグループ認可を迂回できない。
現行コードでは `systemAdmins` テーブル、関連 API、`/admin` UI は実装済みである。
設計の正本は `docs/system-admin-authorization.md` を参照する。

## 7. 画面とルーティング

ルート定義の正本は `src/router.tsx`（E2E専用ルートは `src/routing/e2eRoutes.tsx`）。画面の一覧は `docs/current-implementation.md` 3節、画面仕様は `docs/ui-ux-design.md` を参照する。E2E専用ルートは、開発時と release candidate の E2E build だけで有効にする。

現行コードには `/sign-in`、`/weeks/:weekStartDate/review` の個別ルートはない。
サインイン画面は `App.tsx` の未認証表示で扱う。振り返りメモとセッション完了UIは表示せず、
既存データ互換のためバックエンドのフィールドとmutationだけを維持する。

## 8. データ設計

テーブルの項目・型・必須/任意の正本は `convex/schema.ts`。

家計簿の中心データは `expenseEntries` に寄せ、入力元原本は `sourceDocuments` を正本とする。
`receipts` は既存データ互換のため当面残す。互換方針は 21 節を参照する。

- 家計データのテーブルは、所有境界として `groupId` を持つ。
- 日付は `YYYY-MM-DD` の文字列、金額は日本円の整数で持つ。
- `receipts.type` が未設定のレコードは支出として扱う。
- `users.monthlyIncome` は保存だけで、集計には使わない（`docs/current-implementation.md` 10節）。

### 8.5 aiExpenseDrafts

支出AI登録では、AI解析結果を既存 `receipts` に直接保存せず、未確定の下書きとして
`aiExpenseDrafts` に保存する。下書きも家計データと同じくグループ所有データであり、
`groupId` を保存する。query/mutation/action ではクライアントから渡された `userId` を
信用せず、サーバー側で取得した認証ユーザーの active group と下書きの `groupId` が一致することを確認する。

`registeredReceiptId` は旧登録経路の保存済みデータ用で、主導線では設定しない。

`reviewReasons` は文字列自由入力ではなく、UI表示と分類ロジックで扱える固定 enum とする。

分類ロジックでは、主要フィールドの信頼度しきい値を `0.8` とする。レシート下書きは
日付、1円以上の金額、店名または支払先相当の名称、カテゴリ候補、主要フィールドの信頼度が
揃っている場合に `ready` とする。自動解析されたコンビニ払込票は支払先と支払内容の両方が必要であり、
不足する場合は `needs_review` として `missing_required_field` を付与する。レビュー編集時はこれらを
「店名・内容」へ統合した `shopName` で補正できる。

`unknown` の書類種別、カテゴリ未確定、AI警告、主要フィールドの低信頼度、下書き金額と明細合計の
不一致がある場合も `needs_review` とし、該当する `reviewReasons` を保存する。
明細が2カテゴリ以上に分かれた場合は `multiple_categories` として `needs_review` にし、ユーザーが
カテゴリ別登録候補を確認した更新時だけ確認済みとして `ready` へ遷移できる。
画像解析直後は `user_confirmation_required` を付与して常に `needs_review` とする。確認フォームから
`updateForReview` を実行すると当該理由を除去し、確定したレシート記載日を `draft.date` に保存する。
カテゴリ別に生成する全 `expenseEntries.date` はこの確定日を使い、`createdAt` は登録時刻に限定する。

AI支出下書き一覧の画像プレビューは、画像送信時にクライアントのReact stateで保持している
リサイズ済みData URLを利用する。画像本体は `aiExpenseDrafts`、`receiptAnalysisImageJobs`、
Convex Storageへ保存しないため、ページ更新・別端末・別セッションではプレビューできない。
同時に選択または撮影した画像群は、クライアントの `sessionBatches` に `batchId`、対象ジョブID、
ファイル名だけを保持し、`listJobsByBatch` で取得したジョブの `jobId` / `draftId` と結合して同一バッチの進捗を表示する。
バッチ情報も永続化せず、複数バッチの登録対象を混在させない。
失敗ジョブの「再解析」は同じセッションの画像を再送し、「再撮影」はカメラまたはファイルから
新しい画像を選んで同じジョブを再試行する。保存済みの `needs_review` ジョブも同じ再解析導線を
利用でき、セッション画像がなければ画像を選び直す。解析完了時は旧下書きの `updatedAt` を検証し、
再解析中にユーザーが編集した場合は新しい解析結果を破棄して旧下書きを維持する。画像品質の失敗ヒントは固定の一般案内であり、自動画質診断ではない。

バッチの「まとめて登録」は、紐付く全ジョブが `ready` であり、登録準備OKの下書きIDが
同一バッチ内で揃った場合だけ有効にする。`queued` / `running`、`needs_review`、`failed`、
ジョブ未反映が残る間は無効とし、個別の確認・再試行・削除による既存の状態遷移を利用する。
初期表示の下書きなどセッションバッチに属さない項目は、従来どおり個別選択の一括登録対象とする。

画像解析では所属グループの有効カテゴリ名を先に取得し、OpenAIのプロンプトへ命令ではなくJSONデータとして渡す。
構造化出力の `categoryName` は空文字列または有効カテゴリ名の動的 enum に制限し、下書き全体と各明細で
アプリのカテゴリ名へ完全一致させる。返却後は従来どおりサーバー側で `categoryId` を解決する。

### 8.6 aiExpenseDraftItems

明細行は親ドキュメントの配列にせず、`aiExpenseDraftItems` として別テーブル化する。
MVPの画面で全明細を常時表示しない場合でも、将来の複数カテゴリ登録へ安全に拡張できる
構造にする。

`groupId` は親だけでなく明細にも保存し、明細単体の取得でもグループ境界を確認できるようにする。金額が負になるのは値引き明細だけとする。

登録時は `normalizedAmountYen` を優先し、未設定時は `amountYen` を使う。税額集計行（例: 消費税計）は明細として登録しない。

## 9. Convex index設計

index の正本は `convex/schema.ts`。グループ削除の purge が各テーブルで使う index は `lib/convex/groupDeletion/convexGroupPurgeStore.ts` にある。

- 家計データを一覧・集計で読む index は `groupId` で絞る。親の ID で引く index（`by_draft_id` 等）を使うときは、呼び出し側でグループの所属を確認する。
- 増え続けるテーブルは、全件を読んで絞り込まず、index と件数上限で範囲を絞る。

## 10. Convex function設計

公開・internal 関数の正本は `convex/**` のコード。ここには、コードだけでは分かりにくい設計上の決まりを書く。

### 10.1 手入力（expenseEntries）

現行の入力 UI（`ExpenseEntryForm`）は `expenseEntries` を正本とする。

1枚の入力元を複数カテゴリへ分ける場合も、1件に複数カテゴリIDを保持せず、カテゴリ別の
`expenseEntries` を作成する。AI下書きの値引きは `aiExpenseDraftItems` で負数として保持し、
登録時に同一カテゴリ内で合算する。カテゴリ別正味額が0円以下になる場合は登録しない。

支出の一括カテゴリ変更・一括削除は、成功時に同じ mutation で `managementAuditLogs` へ1件記録する。
記録するのは件数・対象ID・日付・カテゴリだけで、金額・店名・メモは保存しない。閲覧は owner だけができる。

### 10.2 receipts（互換層）

`receipts` は支出と収入の両方を扱う schema 互換として残る。新規手入力は `expenseEntries` を正本とし、
収入は `entryType: "income"`、カテゴリなし、入力内容を `title` に保存する。

### 10.4 categories

`DEFAULT_CATEGORIES` を変更するときは、同じファイルの `DEFAULT_CATEGORIES_SEED_VERSION` を
増やす。これにより既存グループにも次回のseed呼び出しで定義変更の補完が適用される。
無効化状態とユーザーの設定は維持する。
`lib/domain/categories/defaults.test.ts` の版別定義との一致検証が上げ忘れを検出するため、既存版を変更せず対応表に新しい版の定義を追加する。
`groups.defaultCategoriesSeedVersion` はoptionalで、既存データの一括移行は不要。
アプリの変更を戻す場合もこのフィールドを残せば、従来のseed処理を継続できる。

### 10.5 users

`weeklyEndDay` は `weeklyStartDay` から自動算出し、常に7日間の週にする。

### 10.6 export

取得は1回ごとに件数上限があり、超えたことを `truncated` で返す。期間を分けて取得する間に利用グループが
切り替わったら、`expectedGroupId` の不一致としてエラーにする（別グループの行を混ぜないため）。

### 10.7 receipt image consent

画像を外部APIへ送信する前に、ユーザー単位の同意を確認する。
この同意は画像送信の可否判定だけに使い、保存の認可やユーザー識別には使わない。

### 10.8 AI expense drafts

税率別の対象額・税配分・登録額は `reinterpretDraftTax` で現在の商品と独立した印字証拠から導出する。プレビュー・保存・再表示・登録ガードは同じ境界を使い、計算済みの `taxSummaries` を次の計算の証拠にはしない。

原文は `rawObservation`、元の抽出値は `receiptInterpretation` に保持する。元のsnapshotがない旧下書きは、初回の再計算時に `source: legacy_projection` として保存する。旧フォームの明示訂正は `receiptUserOverride.taxSummaryCorrections` に履歴として保持し、対象額等を再入力にしない。税額の明示訂正だけを原文税額と区別して照合する。汎用の税内訳フォームと専用公開更新mutationは廃止する。

旧税サマリの対象額・税額・税込補助額は、元のsnapshotを含めて再計算に使用しない。税額の明示訂正はフィールド単位の編集記録を必要とし、metadataのない旧形式は税内訳単独の編集で、同率の元snapshotが一意かつ税額変更を証明できる場合だけ訂正として扱う。対象額のみの訂正、元値と同値の履歴、元snapshot欠落・重複、商品から生成した値を税額訂正へ昇格しない。

外税の推定は、現在の商品・許容端数処理・支払合計が一意に定める税率別組み合わせだけを確定する。複数の組み合わせが成立する場合、原文が矛盾・不読の場合、商品に未確認の税率・価格区分が残る場合は登録を保留する。保存だけで未確認の商品を確認済みへ昇格しない。税モデルの存在判定はプレビュー・保存・登録で共有し、税モデルのない手入力商品の単独配分flagは税モデルとして扱わない。

商品税率・表示価格のユーザー確認保持・解除と、商品別確認・全体税率の競合ルールは `skills/receipt-tax-domain` の「税率判定ルール」を正本とする。ここでは、確認状態が保存・商品置換・snapshot・再表示を跨ぐことと、未保存の商品名に対する税率選択は、今回の選択だけを `confirmedTaxRatePercent` としてレビュー保存へ渡すことだけを設計上の利用前提として扱う。

商品も税情報もないOCR払込票は既存の合計明細登録を維持する。商品なしでも独立した印字税証拠・税snapshot・訂正履歴がある場合は税ガードを省略しない。点数・数量の明示行は支払合計と税証拠から除外し、本物の合計の矛盾・不読は保持する。

### 10.9 receipt analysis jobs

画像はジョブ単位で非同期に解析し、バッチの進捗はジョブの実状態から再計算する。

- 有料の解析を始めるのは `queued` のジョブだけとする。再試行も `queued` へ戻してから同じ経路を通す。
- 1回の枚数・同時に処理中の枚数・ファイル名の長さに上限を設け、超えた受付は拒否する（値と理由は `lib/domain/receiptAnalysisJobs/rules.ts`）。枠の確認とジョブの書き込みは同じ mutation で行う。
- 解析の開始回数は、グループごと・日本時間の暦日ごとに制限する（`lib/domain/receiptAnalysisJobs/dailyUsage.ts`）。Web と LINE は同じ枠を使い、モックの解析も、開始を確定した再試行も1回と数える。
- 止まったジョブは cron が `failed` に確定し、通常の解析失敗と同じ状態にそろえる。既存の再試行導線で処理でき、遅れて届いた解析結果は破棄する。
- 画像の data URL はクライアントのセッション状態にしかない。セッションに残っていなければ、再試行時に利用者が画像を選び直す。

既知の制限: action が draft 作成後・`finalizeAnalysisAttempt` 前に止まると、job に
紐づかない結果 draft が残り得る（draft 側に起動元の jobId を持たないため検出できない）。
再解析 job で起きると、回復→再試行の後に同じレシートの下書きが2件並び得る。
根本対応は draft に起動元 jobId を持たせる schema 変更で、この変更の範囲外。

解析の完了から60分後に `needs_review` の下書きが残っていれば、バッチの作成者へ通知する。
件数はジョブの状態ではなく下書きの状態から、通知を積む mutation の中で数え、0件なら通知しない。

下書きの作成・更新・登録処理では、必ず `ctx.auth.getUserIdentity()` と `groupMembers` から
active group を解決する。`draftId` や `categoryId` を受け取る処理では、取得したドキュメントの
`groupId` と認証ユーザーの active group が一致することを確認する。`aiExpenseDraftItems` は
`draftId` だけでなく `groupId` も保存し、明細単体の取得でもグループ境界を確認できるようにする。

`expenseEntries` への登録時は、既存の週次集計との互換性を優先する。変換方針は次の通り。

| 下書き種別 | 明細がない場合の `expenseEntries.title` 変換方針 |
| ---------- | ------------------------------------------------ |
| `receipt` | `shopName` を使う。空の場合は `payeeName`、`paymentPlace` の順に補完する。 |
| `convenience_payment` | `payeeName` と `paymentPurpose` を連結する。空の場合は `paymentPlace`、`shopName` の順に補完する。 |
| `unknown` | 確認が必要な下書きとして扱い、登録前にユーザーが必要項目を確定する。 |

主導線の `registerReadyDraftsAsExpenseEntries` は `expenseEntries` を作成し、下書きを `status: "registered"` に更新する。
`registeredReceiptId` は現行の登録経路では設定しない。

## 11. 入力バリデーション

画面入力と家計データの登録は、`lib/domain/**` の純粋 TypeScript の検証関数で検証する（支出項目は `lib/domain/expenseEntries/expenseEntryItem.ts`）。同じ関数を画面と Convex の usecase から使い、Convex function では引数 validator（`v.*`）と認可チェックを併用する。Valibot は使わない。

Valibot を使うのはメールテンプレートの payload 検証だけである（`lib/email/templateDefinitions.ts`・`lib/email/templateFactory.ts`）。

| 対象     | ルール                       |
| -------- | ---------------------------- |
| 種別     | `expense` または `income`    |
| 店名（支出） | 入力画面（`/weeks/current/input`）では必須。前後の空白は除去。`/welcome` の最初の1件では任意で、空なら項目名にカテゴリ名を使う。Convex mutation の `shopName` は optional |
| 項目名   | 必須。前後の空白を除去して100文字以下。収入は入力フォームの「内容」を項目名として保存する |
| 銀行名   | 入力フォームに欄はない（収入は項目名で登録する） |
| 金額     | 1円以上9,999,999円以下の整数 |
| カテゴリ | 有効なカテゴリIDのみ         |
| 日付     | `YYYY-MM-DD` として扱える値  |
| メモ     | 任意。500文字以下            |

## 12. 主要ロジック

### 12.1 週計算

- 週の開始曜日は `users.weeklyStartDay` から決まり、未設定は月曜日
- `lib/domain/week/weekDates.calculateWeekStartDate(date, weekStartDay)` で対象日の週開始日を求める
- `calculateWeekEndDate(weekStartDate)` / `getWeekEndDay(weekStartDay)` で週終了日・終了曜日を求める
- 日付は `YYYY-MM-DD` 文字列として扱う

`users.weeklyStartDay` は週セッション作成、receipt / expenseEntries 保存時の `weekStartDate`、
週次サマリーの集計範囲に反映される。`weeklyEndDay` は `weeklyStartDay` から7日間になるよう
自動算出して保存する。

### 12.2 集計

週次サマリーでは、`lib/convex/receipts/spendingEntries.ts` が `expenseEntries` と `receipts` を
統合して以下を算出する。

- 合計支出
- カテゴリ別合計
- 支出件数
- 前週比

**集計互換ルール（adapter: `lib/convex/receipts/spendingEntries.ts`、純粋ルール: `lib/domain/receipt/legacyFallback.ts`）:**

| 対象 | 取得元の選択 |
| --- | --- |
| 日・週・月の支出一覧 | 対象期間に新形式の支出があればそれだけを使う。新形式が収入のみ、または無い場合は旧形式の支出を使う |
| 週収入（ダッシュボード・週次サマリー） | 新形式の収入があればそれだけを使う。新形式の支出のみがある週は収入を空とし、新形式が全く無い週だけ旧形式の収入を使う |
| 月次集計・月収入 | 支出と収入それぞれで新形式を優先し、その種別が無い場合だけ旧形式で補完する |
| 年次集計 | 月ごと・種別ごとに月次と同じルールを適用する |
| 履歴検索 | 新旧両形式を結合する。サマリーの旧形式抑止ルールは適用しない |

新形式の収入があるだけで旧形式の支出をすべて除外するわけではない。週収入と月収入の互換挙動も同一ではない。

集計は Convex query で行う。

`receipts.type: "income"` はschema互換として残す。新規収入は `expenseEntries.entryType: "income"` へ保存する。
週次サマリーとダッシュボードでは `getWeekIncomeEntries` で収入を別途集計し、支出集計や純支出計算には含めない。

週別支出推移のグラフの仕様は `docs/ui-ux-design.md` 5.3節を参照する。

### 12.3 入力補助

- 直前入力の日付とカテゴリを次の入力の初期値に使う
- 過去の `shopName` から候補を出す
- 店名とカテゴリの過去組み合わせから、カテゴリ候補を推定する

### 12.4 レシート税情報の正規化

AI 画像解析では印字事実を抽出し、`lib/domain/receipt/tax/interpretReceiptTax.ts` で税率別集計との整合性から税コンテキストを解決・正規化する。

- 外税・内税・混在を `amountBasis` と `taxSummaries` に分離する
- 登録額は `normalizedAmountYen` を正本とし、未設定時は `amountYen` にフォールバックする
- 税額集計行は明細として登録しない
- 税率・税込税抜区分の証拠優先順位、マーカー条件、未解決条件、推測しない負例は `skills/receipt-tax-domain` の「税率判定ルール」を正本とする。一意に解決できない場合は未解決のまま確認対象にする
- 警告コード（`unresolved_tax_rate:items[i]`, `unresolved_amount_basis:items[i]`, `taxable_amount_mismatch`, `missing_tax_items` 等）は下書き・明細の `warnings` に保存し、UI では `src/features/receipt-review/utils/taxWarnings.ts` で日本語化する

税込・税抜の基準換算は `taxAmountBasis.ts` に集約する。

- 税率別に、同じ確定済み価格区分の明細合計と、印字税額でその区分に換算した対象額を完全一致で照合する。例: 税込対象額436円・印字税額32円は税抜404円となり、税抜98・138・168円の明細合計と一致する。
- 換算には税率からの税額再計算を使わない。区分の宣言と税モードの矛盾、負の税額、税込額の算術矛盾、不明な区分は換算対象にしない。金額一致による税率・価格区分の確定禁止と1円差の扱いは `skills/receipt-tax-domain` の「税率判定ルール」を正本とする。
- 同一税率・同一印字税額・同一税込対象額を表す税込/税抜サマリは計算用に重複排除し、`allocateTax` で印字税額を一度だけ配分する。画面の外税小計・税額集計と照合パネルの小計も同じ同値判定を使う。印字証拠の元の `taxSummaries` 配列は保持する。税額推定では検証済み候補を選別してから重複排除する。
- 補正プレビュー・保存時再解釈・登録ガードは `reinterpretDraftTax.ts` を共有し、画面の金額確認・税率別照合も同じ基準換算を使う。矛盾や未配分を登録可能にするための補正は行わない。

Issue #890の回帰例（すべて8%、対象額は税込、商品印字額は税抜）:

| 商品印字額（円） | 対象額・支払額（円） | 印字税額（円） | 配分税額（円） | 税込登録額（円） |
| --- | --- | --- | --- | --- |
| 98 / 138 / 168 | 436 | 32 | 8 / 11 / 13 | 106 / 149 / 181 |
| 132 / 108 | 259 | 19 | 10 / 9 | 142 / 117 |
| 109 / 78 / 58 | 264 | 19 | 8 / 6 / 5 | 117 / 84 / 63 |

最後の例は印字税額19円を保持し、再保存で税20円・合計265円へ変化させない。入力は[共通回帰fixture](../lib/domain/receipt/tax/fixtures/receiptTaxBasisCases.ts)、画面の照合は[基準換算テスト](../lib/domain/aiExpenseDrafts/reviewChecks.basis.test.ts)、補正・再保存・登録は[E2E](../e2e/ai-expense-queue.basis-regression.spec.ts)で検証する。

全体の税設定と、商品・税内訳の補正から派生した税判定は区別して保存・復元する。

- `receiptUserOverride.fields` の `receiptTaxDecision.priceTaxTreatment` / `receiptTaxDecision.taxRateComposition` は、その操作でユーザーが明示した全体設定の軸だけを記録する。税判定更新時には古い軸の記録を置き換える。
- `mapDraftToReviewForm` は記録のある軸だけを全体設定へ復元し、商品・内訳由来の派生値を再保存時の全体設定として送信しない。片方だけの全体設定でも、もう片方の派生値を商品へ一括適用しない。
- 明示的な全体「不明」は `totalOnly` を維持する。旧形式の `receiptTaxDecision` 記録だけがある場合は、保存済み `totalOnly` または商品・内訳の補正記録がない場合に限り「不明」の軸を復元する。商品のみの「不明」は明細確認の対象であり、合計のみの登録へ自動変更しない。

## 13. CSVエクスポート設計

CSVは `/export` 画面からクライアント側で生成し、CSV文字列は `lib/domain/export/exportCsv.ts` の
`buildExportCsv` が組み立てる。画面の操作、取得時の扱い、エスケープ規則は
`docs/current-implementation.md` 4.6節を参照する。

出力列:

- 日付
- 種別（支出/収入）
- タイトル
- カテゴリ
- 金額（円整数）
- メモ

行は `buildExportCsv` がCRLFで連結し、BlobにUTF-8 BOMを付けて
`suzumemo-export-<開始日yyyymmdd>-<終了日yyyymmdd>.csv` としてダウンロードする。

## 15. ホスティング

Vite SPAはVercelで配信する。

初期MVPでは独自ドメインを使わず、Vercelが提供する `*.vercel.app` URLを使う方針だった。

現行の固定PREVIEWは `preview.suzumemo.jp` を使う（`.github/workflows/preview-deploy.yml` の `PREVIEW_DOMAIN`）。PR Previewとリリース候補はVercelのデプロイURLを使う。本番URL・リリース手順は `docs/production-release.md` を参照する。

Cloudflare Workers固有の処理が必要になった場合に、Hono追加を検討する。

## 16. 環境設計

DEV / PREVIEW / PROD の3環境を分けて構築する。

| 領域           | DEV                                              | PREVIEW                                          | PROD                                              |
| -------------- | ------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------- |
| フロントエンド | Vercel Preview URL、またはlocalhost              | `preview` branch の Vercel Preview              | Vercel Production URL                             |
| URL            | localhost、またはPRごとのVercel URL | `https://preview.suzumemo.jp` | `https://www.suzumemo.jp` などのProduction URL |
| Clerk          | Development instance                             | Development instance                             | Production instance                               |
| Clerk認証方式  | Google OAuth                                     | Google OAuth                                     | Google OAuth                                      |
| Convex         | 通常開発はlocal deployment、PR CIはジョブ専用の匿名local backend。公開Webhook確認等だけcloud dev | fixed staging deployment | production deployment |
| データ         | テストデータ                                     | 統合確認・PROD候補確認用の代表データ             | 実ユーザーデータ                                  |
| 環境変数       | `.env.local`、Vercel Preview env                 | GitHub Environment `Preview`、Vercel Preview env、Convex staging env | GitHub Environment `production`、Vercel Production env、Convex Production env |

### 16.1 環境分離方針

- DEV/PREVIEWとPRODでClerk instanceを分ける
- DEV/PREVIEW/PRODでConvex deploymentを分ける
- PREVIEWはPR単位の通常Previewと区別し、`preview` branchの統合確認とPROD候補確認として扱う
- DEVのGoogle OAuth callback URLに本番URLを入れない
- PRODのGoogle OAuth callback URLにローカルURLを入れない
- PREVIEWではClerk Development instanceを使い、Clerk Production instanceをPreview URLで使わない
- DEVデータをPRODへ手動投入しない
- PREVIEWデータをPRODへ手動投入しない
- PRODの環境変数をローカル開発に流用しない
- PROD反映は `production-release.yml` から実行し、Actions以外を正規ルートにしない。本番反映の承認は `preview -> main` 昇格PRのマージ（手動実行では実行操作そのもの）で行う

### 16.2 必要な環境変数

変数の一覧・環境ごとの要否・設定場所は `docs/environment-variables.md` を正本とし、ここには複製しない。設計上の要点だけを書く。

- フロントエンドは `VITE_` 付きの公開値（Clerk publishable key・Convex URL）だけを持つ。秘密鍵を `VITE_` 付きにしない
- `CONVEX_DEPLOYMENT` は Convex CLI の deployment 選択に使う（Convex deployment の環境変数ではない）。通常のローカル開発では `.env.local` に置き、`e2e:isolated` や CI の分離 E2E では `scripts/lib/ci-convex-env-boundary.mjs` が一時ファイル `deployment.env` に書いて `--env-file` で Convex CLI へ渡す
- `CLERK_JWT_ISSUER_DOMAIN` は Convex deployment の環境変数で、DEV/PREVIEW/PRODそれぞれのClerk Frontend API URLに合わせる

ローカルではClerk CLIとConvex CLIにより `.env.local` が生成される。`.env.local`、`.vercel/`、`.agents/`、`.pnpm-store/`、`.npmrc` はGit管理外にする。

VercelにはPreview / Productionの環境変数を分けて登録する。Production secretをローカル開発へ流用しない。

### 16.3 デプロイ方針

- PRまたは開発ブランチをDEV/PR Previewに紐づける
- `preview` branch への push は `preview-deploy.yml` からPREVIEWへ自動デプロイする
- `main` pushで `production-release.yml` が起動し、リリース候補E2Eの成功後に承認待ちなしで本番へ反映する。手動実行は `main` / `release/*` refを受け付ける。正規手順は `docs/production-release.md` を参照する
- PROD反映は Convex Production、Vercel Production、PROD smoke checklist の順で実行する
- schema変更はまずDEV Convex deploymentで確認する
- schema変更を含むリリース候補はPREVIEW Convex deploymentで代表データを使って確認する
- Clerk設定変更もまずDEVで確認する
- PROD反映前に、Googleログイン、主要CRUD、週次サマリー、設定保存を確認する

### 16.4 データ移行方針

MVPでは自動migrationを最小限にする。Convex schema変更時は、以下を確認する。

- 既存PRODデータが読めなくならないか
- 必須項目追加で既存データが壊れないか
- query/mutationの認可条件が維持されているか

#### 完了済みのデータ移行

- 下書き一覧の保存サマリ: 2026-10-20、本番 verify の `remaining` 0。
- 登録済み下書きの登録日時: 2026-11-15、本番 verify の `remaining` 合計 0。
- 下書きの金額・税判定: 2026-11-15、本番 dryRun の `needsReasonRemoval`・`needsSummaryOnly`・`needsUpdate`・`skippedOverLimit` はすべて 0。
- 退会済みユーザーの LINE 連携データ: 2026-11-15、本番 verify の `remainingOrphanLinks`・`remainingOrphanRequests`・`remainingOrphanAuditLogs` はすべて 0。
- 旧グループ削除監査: 2026-11-15、本番 verify の `remainingOrphaned`・`unmigrated`・`skipped`、dryRun の `orphaned`・`convertible`・`skipped`・`alreadyProcessed` はすべて 0。 同日の監査移行記録の全件確認では `scanned`・`migrated`・`skipped`・`failed` はすべて 0。

#### aiExpenseDraftItems の printedAmountYen 欠落行（据え置き・backfill 不実施）

2026-11-01 の本番件数取得（件数のみ・read-only）で、`printedAmountYen` を持たない `aiExpenseDraftItems` が 21 行存在することを確認した。これらは `printedAmountYen` 追加前の書き込み経路、または同フィールドを書かなかった過去の明細置換 writer で作られた可能性がある行である。行単位の作成経路・同値性は件数集計では証明できない。

**方針は据え置き（backfill しない）とする。** `amountYen` からの推定補完は行わない。理由は次の通りである。

- `amountYen` と真の印字額の同値性が行単位で証明できない。親下書きに AI 解釈スナップショットが無く、突合材料が存在しない
- backfill 後は真の印字額と区別がつかず、マーカーなしには不可逆となる
- 各読取経路は既存の fallback で欠落を許容している（表示は `printedAmountYen ?? normalizedAmountYen ?? amountYen`、税処理入力は `printedAmountYen ?? amountYen`）ため、一括書き込みの実益がない

**残す条件**: `printedAmountYen` は persisted では optional のまま維持し、読取側の fallback 規則を変更しない。fallback を整理・必須化する変更は、欠落行への影響評価を先に行うこと。なお欠落行の親下書きで review・登録後更新による明細置換、または税再解釈が走れば、現行 writer が `printedAmountYen`（再解釈時は入力 fallback 値）を書くため欠落は解消されうる — これは行単位の経路確定ではなく、現行コードの振る舞いに基づく可能性の記述である。

**個別対応**: 行単位の経路特定が必要になった場合は、本番監査証跡（変更履歴等）の照合を個別案件として扱う。件数集計からの推定で個別行の値を確定・補完しない。

#### aiExpenseDraftItems の lineType 欠落行（据え置き・backfill 不実施）

2026-11-01 の本番件数取得で、`lineType` を持たない `aiExpenseDraftItems` が 49 行、加えて `receiptInterpretation`・`receiptUserOverride` 内の埋め込み明細にも各 6 件存在した。埋め込み側は明細行のスナップショット複写であり、独立テーブル側と同一の論理明細を二重に数えうるため、合算しない。`lineType` は 2026-09-04 に追加された項目で、それ以前の書き込み経路の産物と整合する。

**方針は据え置きとする。** 理由は次の通りである。

- 欠落時の読み取りは設計済み fallback が2系統ある: 値引き判定は `lineType === undefined` のとき品目名ヒューリスティック（`isDiscountItemName`）に落ち、review 上の同一性比較は `lineType ?? "item"` として扱う。どちらも現行コードの意図した互換動作である
- itemName から機械的に補完すると、欠落時に2系統が異なる解釈をしうる行（値引き名の品目は name 系では「値引き」・`?? "item"` 系では「item」）で、どちらの意味を確定すべきかが行単位で判断できない
- review 置換 writer は `item.lineType ?? previous.lineType` を書くため、提出・先行の両方が無ければ欠落のまま維持される — 欠落の存続自体が現行の許容動作である

**残す条件**: `lineType` は persisted optional のまま維持し、2系統の欠落時 fallback を変更しない。必須化するには行単位の値確定根拠が要る — 件数だけでは必須化を正当化しない。

#### aiExpenseDrafts の receiptDataContractVersion 欠落（据え置き・backfill 不実施）

2026-11-01 の本番件数取得で、`receiptDataContractVersion` を持たない `aiExpenseDrafts` が 40 件中 23 件存在した。同項目は 2026-08-25 の契約導入時に追加され、`createFromExtraction` が新規解析時にだけ `RECEIPT_DATA_CONTRACT_VERSION`（現在値 1）を dual-write する。

**方針は据え置きとする。** 理由は次の通りである。

- 欠落は「契約導入前に作られた下書きである可能性」を示すが、来歴は確定しない。導入前 writer 以外にも、バージョンを書かない別経路・更新・部分書込でも未設定はありうる。契約適合を検証していない行に `1` を書くと「その契約で作られた」という未証明の主張を行に刻むことになる
- 現行コードで値を読んで処理を分岐する reader は存在しない（UI マッパーへの pass-through のみ）ため、補完しても動作上の実益がない
- schema は `v.optional(v.literal(1))` で、将来バージョンが増えたとき「無印 = 来歴不明・契約検証なし」として扱える設計が維持される

**残す条件**: optional literal のまま維持し、新規解析経路の dual-write を継続する。既存行への値書き込みは「その契約で作られた」という主張を伴うため、行単位の契約検証証拠なしには行わない。

#### aiExpenseDrafts の receiptUserOverride.taxSummaryCorrections（据え置き・現役フィールド）

2026-11-01 の本番件数取得では、調査時点の 40 draft いずれにも `taxSummaryCorrections` が存在しなかった。これは「その時点で存在しない」ことの確認であり、過去に一度も書かれていない証明・ユーザーが一度も訂正していない証明のどちらでもない。

**方針は据え置きとする（現段階で撤去しない）。** 理由は次の通りである。

- 書き込み経路は現役である: `buildReceiptUserOverride` が訂正値が非空のときだけ書く（`?.length` 条件）。調査時点の不在はこの条件付き書き込みと整合するが、来歴（未訂正・書込失敗・削除・別経路）は件数では区別できない
- 存在の有無に意味がある: `resolveReceiptTaxCorrections` はフィールドの「存在」で早期 return するため、空配列を持つ行は派生訂正を抑制する。欠落と空配列は意味が異なり、値を書いて状態を作ってはいけない
- 欠落・空・非空の3状態を保持する契約なので、撤去にはこの区別を維持できる代替表現（例: フラグ・別フィールドへの移設）の設計と移行が要る — 機能廃止だけが撤去手段ではない

**残す条件**: 条件付き書き込みと「存在で早期 return」の読み取り契約を維持する。撤去を検討する場合は、欠落・空・非空の3状態を等価に表現できる形式への移行設計を先に行い、互換性を検証してから判断する。

## 17. テスト方針

層の選び方とシナリオの決め方は `skills/test-design`、E2E の実行範囲は `docs/development-process.md` を正本とする。認可については 6.2 節の条件を必ずテストする。

## 19. リスクとトレードオフ

| リスク             | 内容                                | 対策                                                            |
| ------------------ | ----------------------------------- | --------------------------------------------------------------- |
| ベンダー依存       | ConvexのDB/Functionsに依存する      | データモデルを単純に保ち、CSV/JSONエクスポートを用意する        |
| SQL分析がしづらい  | Postgresほど自由なSQL分析ができない | MVPでは不要。必要になれば外部分析基盤へのexportを検討する       |
| オフライン入力なし | 通信不安定時に入力できない          | MVPではエラー表示と再試行を優先し、将来オフライン対応を検討する |
| 認可漏れ           | 他グループのデータが見えると致命的  | 全query/mutationで `groupMembers` と `groupId` を必ず確認し、テストする |
| Hono追加時の複雑化 | API層が増えて責務が曖昧になる       | Convexで足りない要件が出るまで追加しない                        |
| 環境混在           | DEVのClerkやConvexがPRODに混ざる    | Clerk application、Convex deployment、環境変数を明確に分離する  |

## 21. 支出項目モデルと互換

家計簿の中心は `expenseEntries`（カテゴリ別の支出・収入）とし、レシートや払込票などの入力元は `sourceDocuments` として分ける。

- 手入力・AI 登録の正本は `expenseEntries`。手入力では `sourceDocumentId` なしを許容し、AI 登録では `aiExpenseDraftId` で下書きと紐づける。
- `sourceDocuments` は schema だけがあり、公開 CRUD API は未実装。1つの入力元から 0 件以上の `expenseEntries` を作れる設計だが、現行フローでは使っていない。
- `receipts` は互換層として維持する。新旧データの取得元の選び方は 12.2 節を正本とする。

## 22. N2. P1 LINE連携基盤

### 22.1 LINE channelとuserIdの境界

LINE Login channelとMessaging API channelは、同じ環境内で同一LINE Providerに所属させる。同一Provider配下では、LINE Login callbackで取得したuserIdとMessaging API WebhookのuserIdを同一の連携キーとして扱える。Development、Preview、Productionはそれぞれ別Provider・別channel・別secretを使い、環境をまたいだuserIdや設定を共有しない。

LINE連携はClerkのWeb認証を置き換えず、Clerkの`identity.tokenIdentifier`に紐づく外部連携として実装する。LINE userIdをクライアント引数の認可キーとして信用せず、サーバー側で有効な連携レコードからkakeibo userIdを解決する。

### 22.2 OAuth 2.1 + PKCE連携

1. 認証済みユーザーがWeb設定画面から連携開始を要求する。
2. サーバーが短命な一回限りのstate、nonce、PKCE verifierを生成し、ユーザー識別子と有効期限を保存する。クライアントへの戻り値は `{ authorizationUrl }`。real mode では `state`、`nonce`、`code_challenge`、`code_challenge_method=S256` を含む LINE Login の認可URLを返す。mock mode では表示中のアプリと同じオリジンの callback へ遷移する相対 URL を返す。
3. LINE Loginへリダイレクトし、callbackではraw queryのcode/stateを受け取る。
4. stateを原子的に予約して再利用を拒否し、LINE token endpointへcode、redirect URI、verifierを送る。
5. ID tokenのnonce、audience、issuer、有効期限を検証し、取得したLINE userIdを有効な連携として保存する。
6. callbackは秘密値を返さず、成功・失敗の結果コードだけをWeb設定画面へリダイレクトする。

連携解除はClerk認証済みユーザーからのみ実行でき、解除済みレコードはWebhookから解決できない。再連携時は同じkakeiboユーザーまたは同じLINE userIdに残る旧activeレコードを原子的に失効させる。

### 22.3 Webhook受信と非同期処理

Convex HTTP Actionの`/webhooks/line`で、JSON変換前のraw bodyと`x-line-signature`をHMAC-SHA256で検証する。署名不一致、署名欠落、payload不正は処理せず、検証済みイベントだけを内部mutationでclaimする。

`webhookEventId`を冪等キーとして保存し、再送イベントは返信・後続処理を重複させない。text、image、postback、follow、unfollowを型付きイベントとして分類し、activeな連携のtextイベントは読み取り専用サマリーdispatcherへ、imageイベントは画像intake dispatcherへ渡す。未連携ユーザーへは家計データを返さず、必要な案内返信だけをLINE clientへ渡す。text本文とpostback dataはWebhook行に保存せず、返信ジョブへの引数としてだけ渡す。画像本体はWebhook行にも下書きにも保存しない。

payload全文、署名、reply token、LINE userId、家計データをログや監査記録へ保存しない。テストコードと CI ジョブ内の疑似Webhookは mock client を使い、実 LINE API に依存しない。共有する DEV / Preview Convex で人間が `LINE_INTEGRATION_MODE=real` を入れた場合、CI はその値を維持するため、その deployment からは実 LINE API を呼びうる。

### 22.4 LINE読み取り専用サマリー

連携済みユーザーのtextメッセージは、claimと原子的に内部actionを予約し、`replyToken`はジョブ引数としてだけ渡す。サマリー生成はClerk公開queryを使わず、activeな`lineAccountLinks`から解決したkakeibo `userId`と、Webと同じactiveグループ解決で内部queryする。

返信は読み取り専用で、今週の支出合計、今週の収入合計、カテゴリ別支出、直近3週間の支出推移をテキストで返す。グループ内のカテゴリ名と一致するメッセージ、または文中から抽出したカテゴリ候補がそのカテゴリの今週支出だけを返す。完全一致コマンドに加え、代表的な言い回しはルールベースで同じintentへ正規化する。未知のテキストはカテゴリ検索へ落とさず使い方案内のみ返す。グループ文書が無い所属、または削除済みグループでは家計金額を返さない。データがない場合は専用の空メッセージを返す。支出・収入の登録、更新、削除、個別レシート全文は返さない。

### 22.5 LINE channel default Rich Menu とクイックリプライ

Messaging API channel の default Rich Menu は、既存の読み取り専用テキストコマンドをタップで送るための channel 設置物である。セル定義の正本は `lib/domain/lineSummary/richMenu.ts` とし、画像は `docs/line/rich-menu-readonly-summary.png` を使う。

- サイズは full size の 2500x1686、2行3列、chat bar は「家計簿」
- セルは「今週の家計」「支出」「収入」「カテゴリ別」「週別推移」「使い方」の6つ。各セルの action は `message` のみとし、送信テキストは現行の `parseLineSummaryCommand` が解釈できる語句に固定する
- リッチメニューセルに postback、URI、per-user Rich Menu、画像送信・登録操作は置かない
- レシート送信案内と Web 導線は、ヘルプ文面とサマリー返信のクイックリプライで出す。Web URI は `APP_BASE_URL` の `/weeks/current/input` に限定する
- 未連携ユーザーの返信には家計操作のクイックリプライを付けない。channel default メニューは見えるが、返信は連携案内だけとし家計金額は出さない
- 連携済みユーザーのタップは現行どおり text イベントとしてサマリー dispatcher へ入る
- 実行時アプリは Rich Menu を自動作成・自動適用しない。設置は `pnpm run line:rich-menu -- --apply` を人間が非Productionで実行する。Production への適用は別途人間承認とする。CI と mock mode では LINE API を呼ばない。
- リッチメニュー画像と rich menu ID は secret ではない。channel access token は secret のまま扱う。

### 22.6 LINE画像intakeとAI下書き

連携済みユーザーが1:1で送ったレシート画像は、`messageId` をキーに Messaging API の content 取得を内部actionで行う。取得バイナリはaction内の一時値だけとし、`lineWebhookEvents` / `lineImageJobs` / `aiExpenseDrafts` / Convex Storage へ画像本体を保存しない。`lineImageJobs` は `webhookEventId`、kakeibo `userId`、`messageId`、処理状態、任意の `skipReason` / `draftId` / 日次利用枠の消費状態と消費先groupId、作成・更新時刻を持つ。

- 認可は unique な active `lineAccountLinks` から解決した kakeibo `userId` を使い、LINE userId を認可キーにしない。Clerk は webhook HTTP action に載せない。
- 未連携、複数active linkの不整合、グループ未所属、activeグループ未解決では下書きを作らず、家計金額も返さない。未所属・未解決の返信文は読み取り専用サマリーと同じ文言を使う。
- OpenAI へ送る前に、既存Webと同じ `users.receiptImageExternalApiConsentAcceptedAt` を確認する。LINE画像送信そのものを同意とは扱わない。同意UIはLINE側に作らない。
- 抽出と下書き作成は Web と同じ `extractReceiptFieldsFromImage` と `classifyCreatedDraft()` を使う。画像作成直後は `user_confirmation_required` により常に `needs_review` とする。`expenseEntries` / `receipts` への自動登録はしない。
- 有料解析の開始前に、Webと同じグループごと・日本時間の暦日100回の日次利用枠を同じtransactionで消費する。上限に達していれば有料解析は実行せず、jobを `daily_limit` でスキップし、上限に達した案内を返信する。枠の判定・消費は `lib/convex/receiptAnalysisJobs/dailyUsageConsumption.ts` をWeb経路と共有する。初回消費で消費先groupIdをjobへ保存し、自動再試行ではactive groupが変わってもそのグループのカテゴリと保存先へ固定する。固定先グループへの現在の所属が無ければ別グループへ切り替えず、下書きを保存しない。
- 返信は Messaging API の reply のみとし、Push は使わない。確認導線は `APP_BASE_URL` の `/weeks/current/input` へ誘導する。返信文に家計金額を含めない。
- 過大または非対応画像はリサイズせずスキップして失敗返信する。解析失敗時は Web と同じ failed 下書きを残す。
- Development / Preview / CI の未設定時は `LINE_INTEGRATION_MODE=mock` と `RECEIPT_IMAGE_EXTRACTOR_MODE=mock` を既定にする。preview-deploy と e2e は既存の `LINE_INTEGRATION_MODE=real` を上書きしない。`real` のときは共有 DEV / Preview deployment から実 LINE API を呼びうる。テストコード自体は mock client のまま実 LINE に依存しない。
