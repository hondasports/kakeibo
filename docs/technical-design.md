# 軽く・サクッと記録できるWeb家計簿 技術設計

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

```text
src/
  App.tsx
  App.css
  main.tsx
  router.tsx
  theme.ts
  designTokens.ts              # MUI sx 用デザイントークン（feature 横断）
  designTokens.test.ts
  index.css
  content/                     # Product Update 原稿データ（product-updates.ts）
  generated/                   # 生成物（product-updates.json）
  utils/                       # feature 横断ユーティリティ（例: imageDataUrl）
  lib/                         # 横断ユーティリティ（例: generateProductUpdates）
  routing/                     # E2E 専用ルート（e2eRoutes.tsx, e2eFixtures.ts）
  test/                        # テスト共通ユーティリティ
  types/                       # feature 横断の受け渡し型（例: aiExpenseQueue）
  features/                    # 機能単位（Feature-based）
    ai-expense-queue/            # AI下書きキュー（一覧・アップロード・一括登録）
      components/
        queue/                   # QueueItemCard, QueueSection, QueueStatusHeader 等のキュー表示部品
        AiExpenseQueuePanel.tsx
        QueueContent.tsx
        ...
      context/                   # AiExpenseQueuePanelContext
      hooks/                     # useAiExpenseQueueData, useQueueDelete, useBulkRegister, ...
      types/
      utils/                     # queueContent（キュー表示導出）
      index.ts
    receipt-review/              # AI下書きレビュー（単票レビューダイアログ・税補正）
      components/                # ReviewDialog, ReviewItemCard, ReviewCheckCards, ...
      hooks/                     # useReviewDialog, useReviewSubmit, useReviewTaxOverrides, ...
      utils/                     # mappers, taxWarnings, negativeLineWarnings, ...
                               #   （確認結果の判定は lib/domain/aiExpenseDrafts の reviewChecks 等）
    monthly-summary/           # 月次サマリページ
      components/
      hooks/
      pages/
      utils/
    yearly-summary/            # 年次サマリページ
      components/
      lib/
      pages/
      utils/
    expense-search/            # 支出検索ページ
      components/
      hooks/                   # useExpenseSearchResults
      lib/                     # searchParams, expenseSearchItems
      pages/
    export/                    # データ書き出しページ（CSVダウンロード）
      pages/
    summary-shared/            # 集計系 feature で共有する表示部品・型・util（index.ts なし）
      components/              # CategoryBreakdownCard, ReceiptListCard, ReceiptRow,
                               #   ReceiptGroupRow, IncomeListCard, MonthlyMetricsPanel,
                               #   ExpenseEntryEditDialog, ExpenseEntryDraftItemsEditor,
                               #   ExpenseEntryDeleteDialog, MemoExpandableText, ...
      hooks/                   # useExpenseEntryEditDialogState
      lib/                     # receiptToEntryPrefill
      types/                   # CategorySummary, ReceiptItem, ReceiptGroup, IncomeItem, ...
      utils/                   # bulkSelection, memoExpandableTextUtils
    app-shell/                 # レイアウト・公開・異常系ページ
      components/              # AppLayout, AppDrawer, AppBottomNav, UserMenu, ...
      lib/                     # publicPaths, navigationConfig, siteMetadata, maintenanceMode
      pages/
      index.ts
    auth/
      hooks/
      lib/                     # clerkError, convexError, clerkUserDisplayName
      index.ts
    dashboard/
      components/              # DashboardInputPanel, DashboardSummaryRow, DashboardWeekOverview, ...
      hooks/
      lib/                     # weekOverview
      pages/
      utils/
      index.ts
    expense-entry/
      components/              # ExpenseEntryForm, SingleEntryFields, MultiEntryFields, ...
      hooks/                   # useExpenseEntryForm, useExpenseEntryMode, useExpenseEntrySubmit, useInputPageWeek
      pages/
      types/
      validation/
      index.ts
    group-admin/
      components/              # GroupSettingsPanel, GroupMemberList, GroupInviteSection, GroupDangerZone, ...
      components/dangerZone/   # グループ削除・メンバー解除・権限譲渡の危険操作系
      hooks/                   # useGroupInviteManagement, useGroupRoleManagement, useGroupRenameManagement, ...
      lib/
      pages/
      utils/
      index.ts
    settings/
      components/              # CategorySettingsPanel, CategorySettingsList, WeekDaySettingsPanel, ...
      hooks/                   # useCategorySettings
      pages/
      index.ts
    ui/                        # 横断 UI（アニメーション・状態画面・ナビ等）
      components/              # SuzumemoLoadingState, StatusPageShell, SuzumemoLogoLockup, NavigationBrandLink, NavigationListItemButton, ...
      index.ts
    week/                      # 週ナビ・日付ユーティリティ
      components/
      hooks/
      lib/
      index.ts
    weekly-summary/            # 週次サマリページ
      components/              # WeeklySummaryPanel, SummaryMetricsPanel,
                               #   WeeklyCategoryBreakdown,
                               #   ExpenseBulkCategoryDialog, ExpenseBulkDeleteDialog, ...
      hooks/
      pages/
      types/                   # WeeklySummaryPanelProps（共有表示型は summary-shared/types 参照）
      utils/                   # weeklyExpenseChartData
    account-deletion/          # アカウント削除リクエスト・status UI
      components/
      pages/
      index.ts
    first-run/                 # 初回体験の最後の「最初の1件」（`/welcome`）
      components/              # FirstEntryForm, FirstRunSteps
      hooks/                   # useFirstEntryDate, useFirstEntrySubmit
      pages/                   # FirstEntryPage
      index.ts
    system-admin/                # `/admin` システム管理者 UI
      components/
      hooks/
      lib/                     # displayLabels
      pages/
      types.ts
      index.ts

convex/
  auth.config.ts
  schema.ts
  http.ts                      # HTTP router（route 登録のみ）
  e2eHttp/                     # E2E 専用 httpAction ハンドラ
  e2ePurge.ts                  # E2E テストデータ・孤児グループの purge（internal 関数群）
  users/
    auth.ts
    mutations.ts
    queries.ts
    internal.ts
  groups/
    membership.ts
    mutations.ts                 # createGroup/updateGroupName/setActiveGroup/setMonthlyBudget
    queries.ts
    members.ts                 # removeMember 等
    invitations.ts             # 招待API登録とハンドラへの委譲
    clerkInvitations.ts
    deletion.ts
    e2e.ts
    adminGuards.ts
    auditLogs.ts
    lib/                       # groupDeletion, managementAuditLog, groupName, groupQueryHelpers 等
    ...
  categories/
    queries.ts
    mutations.ts
    internal.ts
  receipts/
    crud.ts
    summaries.ts
  expenseEntries/
    mutations.ts
    internal.ts
  expenseSearch.ts             # 支出検索 query（searchExpenses）
  dataExport.ts                # データ書き出し query（listExportEntries）
  entryFavorites/              # お気に入り支出項目 query/mutation
  recurringRules/              # 定期定義 query/mutation（index.ts）
  savedExpenseSearches/        # 保存検索・最近の検索 query/mutation・E2E cleanup
  weekSessions/
    mutations.ts
    internal.ts
  aiExpenseDrafts/
    queries.ts
    mutations.ts
    internal.ts
    validators.ts              # v.* validator 宣言
    e2eDraftFixtures.ts        # E2E seed 用フィクスチャ
  receiptAnalysisJobs/
    queries.ts
    mutations.ts
    actions.ts
    internal.ts
  receiptImageExtraction/
    extraction.ts              # public action の薄いラッパー
  accountDeletion.ts          # セルフサービス退会リクエスト・ジョブ制御
  accountDeletionActions.ts   # 退会処理の Clerk 連携 action
  email/                      # トランザクションメール送信・抑制・webhook 処理
    actions.ts
    cleanup.ts
    internal.ts
    jobs.ts
    suppressions.ts
    model.ts
    webhooks/
      processResendEvent.ts
      resendWebhook.ts
  lineLink/                   # LINE アカウント連携（link/unlink・監査）
  lineWebhook/                # LINE Messaging API webhook（署名検証・summary 応答・リッチメニュー）
  notifications/              # 通知の enqueue・LINE 通知ジョブ配信
  notificationSettings.ts     # 通知設定 query/mutation
  crons.ts                    # 定期 cleanup ジョブ
  systemAdmins.ts             # システム管理者認可・管理 API
  systemAdminEntry.ts         # action の公開入口で使う権限確認（internalQuery）
  systemAdminWriteActions.ts  # 付与・剥奪・メンバー/ロール操作・復旧・削除再開の action
  systemAdminReverification.ts # Clerk の再認証要求の validator
  systemAdminSearch.ts
  systemAdminMembership.ts
  systemAdminRoleOperations.ts
  systemAdminInvitation.ts     # システム招待の準備・確定（internal）
  systemAdminInvitationAction.ts # システム招待の一覧・送信・取り消し・再送 action
  systemAdminPendingInvitation.ts
  systemAdminPendingInvitationAction.ts
  systemAdminOwnerlessGroupRecovery.ts
  systemAdminGroupDeletion.ts

lib/                           # Convex 外の純粋ヘルパー（api.d.ts 肥大化回避）。以下は主要な例で、現行の構成はコードを正とする
  convex/
    aiExpenseDrafts/           # reviewValidation, convex*Repository, convexDraftWorkflowServices, draftUsecaseDeps, handler グルー, persistTaxInterpretation, ...（v.* validator 宣言は convex/aiExpenseDrafts/validators.ts、E2Eフィクスチャは convex/aiExpenseDrafts/e2eDraftFixtures.ts へ移動）
    expenseEntries/            # expenseEntryHandlers, expenseEntryRepository, expenseEntryValidation
    groups/                    # groupUsecaseDeps, convex*Repository, clerkInvitationLib, invitationHandlers
      clerkInvitationLib/
      invitationHandlers/
    receiptImageExtraction/    # analyzeReceiptImageCore, openaiClient, parse, validators, ...
    receipts/                  # receiptRepository, update, delete, summaryLib, spendingEntries.ts
    dataExport/                # exportEntries（期間内明細の取得・group切替検知）
    entryFavorites/            # entryFavoriteHandlers, convexEntryFavoriteRepository
    recurringRules/            # recurringRuleRepository
    savedExpenseSearches/      # savedExpenseSearchHandlers, convexSavedExpenseSearchRepository
  domain/export/               # buildExportCsv, splitDateRangeIntoMonths
  domain/entryFavorites/       # お気に入り支出項目ルール・repository port
  domain/groups/monthlyBudget.ts # 月予算検証・進捗計算
  domain/recurringRules/       # 定期定義ルール・repository port
  domain/savedExpenseSearches/ # 保存検索ルール・repository port
  domain/receipt/tax/          # interpretReceiptTax, normalizeTaxSummaries, resolveTaxContext, ...
  usecase/entryFavorites/      # お気に入り保存・一覧・削除
  usecase/groups/setMonthlyBudget.ts # 月予算設定・解除
  usecase/recurringRules/      # 定期定義の作成・更新・停止・期日到来分の実績登録
  usecase/savedExpenseSearches/ # 保存検索・最近の検索
  email/                       # メール provider・template 定義（convex/email から利用）

tests/
  workflow/                    # CI workflow・デプロイ設定などの検証系テスト（Vitest）
```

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

現行の主な feature 間依存（テスト以外のファイル。網羅ではなく、向きを把握するための一覧）:

| 依存元 | 依存先 | 用途 |
| --- | --- | --- |
| `app-shell` | `week`, `auth`, `ui`, `expense-search`, `group-admin` | レイアウト・ナビ・ユーザー表示・検索ボックス（`ExpenseSearchBox`）・利用中グループ表示（`ActiveGroupLink`） |
| `account-deletion` | `app-shell` | 状態画面（`PublicStatusPage`）・問い合わせ先 |
| `group-admin` | `auth`, `ui` | OAuth callback パス・初回体験のステップ表示（`FirstRunSteps`） |
| `first-run` | `dashboard`, `expense-entry`, `week`, `ui` | 週セッション（`useWeekSession`）・入力欄の下部固定バー |
| `settings` | `group-admin`, `expense-entry`, `week`, `auth`, `ui` | グループ設定パネル・定期ルールの表示・週設定 |
| `expense-entry` | `ai-expense-queue`, `ui`, `week`, `group-admin` | AI キュー UI・共通 UI・週選択・利用中グループ表示（`ActiveGroupLink`） |
| `ai-expense-queue` | `receipt-review`, `ui`, `src/types` | レビューダイアログ・受け渡し型 |
| `summary-shared` | `receipt-review`, `expense-entry`, `ui` | 明細の確認部品・入力への複写データ型 |
| `weekly-summary`, `monthly-summary`, `yearly-summary`, `dashboard`, `expense-search` | `summary-shared`, `week`, `ui` | 集計表示部品・履歴ナビ（`HistoryNavigation`）・週ユーティリティ |
| `system-admin` | `auth`, `ui` | ユーザー表示名・エラー文言・サインアウト・共通 UI |

feature 間の import に循環は無い（`src/featureImportBoundary.test.ts` が検査する）。`app-shell` → `expense-search`（`AppLayout` → `ExpenseSearchBox`）の1方向で、履歴ナビは `summary-shared` に置く。公開状態画面のfeature側APIは `app-shell` に置き、状態画面レイアウトとブランド・ナビ共通部品は `ui` に置く。`account-deletion` などから `app-shell` へ向かう依存がある。

`/categories` は互換のため残したパスで、`SettingsPage` を表示する。

### 5.2 Convex モジュール分割方針

- **公開 API**（`query` / `mutation` / `action` / `internal*`）は、新しく作るものは `convex/<domain>/` に置く。
  既存モジュールの一部は `convex/` 直下にある（上記ツリーの `systemAdmins.ts`・`systemAdmin*.ts`・
  `accountDeletion*.ts`・`expenseSearch.ts`・`dataExport.ts`・`e2ePurge.ts`・`notificationSettings.ts`・
  `crons.ts`）。`convex/<domain>/` へ移すと `api.<module>.<function>` のパスが変わり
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

#### 5.3.1 集約・リポジトリ・ユースケース（expenseEntries / receipts / aiExpenseDrafts / groups）

`expenseEntries` / `receipts` / 支出一括操作（spending bulk ops）と `aiExpenseDrafts`、
および `groups` では、
ミノ駆動流の「知識をドメインオブジェクトへ寄せる」方針で 4 層に分離している。

| 層 | 配置 | 役割 |
| --- | --- | --- |
| ドメイン | `lib/domain/<domain>/` | 集約 class（`ExpenseEntry`, `Receipt`, `SourceDocument`）、値検証、所有権・利用可否の判定、リポジトリのポート（interface）。Convex の generated 型に依存しない（ID は `string`） |
| ユースケース | `lib/usecase/<domain>/` | 1 操作 1 関数。ポート経由で永続化し、`ConvexError` への写像を担う |
| インフラ | `lib/convex/<domain>/` | ポートの Convex 実装（`*Repository` / `*Reader` / `*Logger`）と handler グルー（`requireGroupMembership` 解決 + 依存構築） |
| プレゼンテーション | `convex/<domain>/` | `mutation`/`query` 定義、引数バリデータ、handler の再公開 |

要点:

- エンティティは「構築時に不変条件を確定」する（`ExpenseEntry.createManualExpense` 等）。
  `fromPersisted` は永続化済みドキュメントの復元専用で再検証しない。
- 所有権（`belongsToGroup`）、更新 patch 構築（`buildUpdatePatch`）、
  一括操作可否（`isSpendingRecord` / `isExpenseRecord`）はエンティティの知識。
- カテゴリ利用可否（存在・所属・isActive・「現行値なら非活性も許容」）は
  `lib/domain/categories/usability.ts` に集約し、メッセージ選択は呼び出し側が行う。
- リポジトリは `findById`/`insert`/`patch`/`delete` の最小ポート。
  `lib/convex/*Repository.ts` が `Id<>` と `string` の写像を吸収する。
- 互換性のため `*Handler` のエクスポート名・`(ctx, args)` シグネチャ・
  エラーメッセージは維持する（既存テスト・aiExpenseDrafts 連携が依存）。
- `convex/receipts/crud.ts` の `deleteReceiptsByUser`（E2E 用内部 API）は
  インデックス走査を伴うユーティリティであり、ドメイン層には移さない。

`aiExpenseDrafts` ではこれに加えて次のパターンを使う。

- **ワークフローサービス・ポート**（`lib/domain/aiExpenseDrafts/draftWorkflowServices.ts`）:
  税再解釈の永続化（`DraftTaxInterpretationService`）、ユーザー上書きスナップショット
  （`DraftOverrideSnapshotService`）、明細置換（`DraftItemReplaceService`）、
  支出エントリのリコンサイル（`DraftExpenseEntryReconcileService`）のように、複数テーブルにまたがる
  永続化オーケストレーションをドメインが定義する interface として宣言し、
  `lib/convex/aiExpenseDrafts/convexDraftWorkflowServices.ts` が既存の
  永続化関数（`persistDraftTaxInterpretation` 等）へ ctx を束縛して実装する。
- `AiExpenseDraft` 集約が所有権・状態遷移ガード（キュー/履歴からの編集可否、削除可否、
  リセット可否、税解釈前提）と登録モード解決を保持し、ユースケースは
  `toConvexError` でドメインの Error を既存メッセージの ConvexError へ写像する。
- QueryCtx は書き込み不可のため、リポジトリポートは `*ReadRepository`（find/list）と
  それを継承する書き込みポートに分離する。
- `convex/aiExpenseDrafts/internal.ts` や `e2eDraftFixtures` 系の internal/E2E 専用
  エンドポイントは層移行の対象外とする。

`groups` ではハイブリッド（集約 class ではなくフィールド型 + 純粋ドメイン関数 +
ドメインサービス・ポート）を使い、次の点を重視する。

- **共有認可カーネル**（`convex/groups/membership.ts`）: `requireGroupMembership` 等は
  categories・weekSessions・receiptAnalysisJobs・aiExpenseDrafts・lineWebhook など
  複数ドメインから呼ばれるため、関数名・シグネチャ・エラー文言を維持したまま内部を
  ポート（`GroupMembershipReadRepository` / `UserDirectoryRead`）経由化している。
- **ドメインサービス・ポート**（`lib/domain/groups/groupServices.ts`）: メール通知キュー
  （`GroupEmailNotificationQueue`）、アカウント削除ガード（`AccountDeletionGuard`）、
  最後の owner 保護（`GroupOwnerTransitionGuard`）、招待クリーンアップ
  （`GroupInvitationCleanupService`）を interface として宣言する。監査ログのポートは
  `lib/domain/groups/managementAuditLogRepository.ts`（`ManagementAuditLogReadRepository`・
  `ManagementAuditLogRecorder`）にある。`lib/convex/groups/` のアダプタは次の既存実装へ委譲する。
  メール通知は `convex/email/jobs.ts`、アカウント削除ガードは `lib/convex/groups/convexAccountDeletionGuard.ts`、
  最後の owner 保護は `convex/groups/adminGuards.ts`、招待クリーンアップは
  `lib/convex/groups/invitationHandlers/`（`revoke`・`staleCleanup`）。
  監査ログのアダプタ（`convexManagementAuditLog.ts`）は委譲せず `ctx.db` を直接使う。
  これにより既存の委譲経路（spy 検証を含む）が保持される。
- **クエリモック互換**: Convex クエリ読み出しは `convex/groups/lib/groupQueryHelpers.ts`
  の `readQueryDoc(s)` 経由に統一し、インメモリテストモックのフォールバック
  （`collect` → `take` → `unique`）を維持する。
- **削除オーケストレーション**（`convex/groups/lib/groupDeletion*.ts` 群）も
  4層へ移行済み。ステージ順序・遷移判定・影響集計の純粋関数は
  `lib/domain/groupDeletion/`（`stages`・`jobTransitions`・`counts`・`impact`）、
  リトライ計画は `lib/domain/common/`（`retry`）、オーケストレーションは `lib/usecase/groupDeletion/`（`startGroupDeletion`・
  `resumeGroupDeletion`・`processGroupDeletionBatch`・
  `processRecipientNotificationBatch`・`processGroupDeletionFailureNotification`・
  `recordBatchRetry`・`runPurgeStage`・`countGroupDeletionImpact`・
  `deleteAllGroupScopedData`）、テーブル横断の ctx.db/scheduler/storage アクセスは
  `lib/convex/groupDeletion/` のアダプタ（`GroupDeletionJobStore`・
  `GroupDeletionPurgeStore`・`GroupDeletionRecipientStore`・`GroupDeletionScheduler`）
  へ隔離した。`convex/groups/lib/` の削除ハンドラはユースケースへ委譲し、
  internal endpoint 名・ステージ順序・削除カウント・通知 dedupe キー・
  エラーメッセージを維持する。
- `convex/groups/e2e.ts`（E2E 専用フィクスチャ）は層移行の対象外とするが、
  `deleteAllGroupScopedData` 内部はユースケースへ委譲済み。

`accountDeletion` も同じハイブリッド方針で 4 層へ移行済み。

- **既存純粋関数の維持**: `classification`・`confirmation`・`errorCategory`・
  `resume`・`status` は既に `lib/domain/accountDeletion/` に存在するため
  そのまま利用し、Clerk 削除エラー分類（`clerkError`）と退会開始前の
  strict 再認証判定（`reverification`）を追加した。
  リトライ計画の純粋関数は `lib/domain/common/`（`retry`）に集約する。
- **ポート**: `AccountDeletionRequestStore`（Reader 分離）・
  `AccountDeletionGroupPurgeStore`・`AccountDeletionUserDataPurgeStore`・
  `AccountDeletionScheduler`・退会開始前のtoken検証 `SessionTokenVerifier`、
  および汎用 `TransactionalEmailQueue`
  （`lib/domain/email/`）を定義。グループ側の既存ポート
  （`GroupMembershipRepository`・`GroupReadRepository`・`UserDirectory`・
  `GroupDeletionJobStore`・`GroupDeletionWorkflowService`・
  `GroupInvitationCleanupService`）を再利用し、bounded read（`limit` 引数）と
  ページネーション（`paginateByUser`）、ユーザー物理削除（`deleteById`）のみ拡張した。
- **ユースケース**（`lib/usecase/accountDeletion/`）: 分類・孤立 membership 回収・
  進行中ガードの共有 helper と、プレビュー/ステータス参照、退会リクエスト開始、
  リトライ、failed purge リセット、準備バッチ、purge 進捗確認、mark 系、
  finalize、完了リクエスト掃除を 1 操作 1 関数で提供する。
- **プレゼンテーション**: `convex/accountDeletion.ts` は endpoint 定義のみを持ち、
  ctx.db/ctx.scheduler の直接アクセスはゼロ。退会開始 mutation は internal で、
  公開入口は `convex/accountDeletionActions.ts` の `"use node"` action である。
  この action は退会開始の本人再認証の条件（正本は `docs/auth-guard.md`）を検証し、
  不足時は `useReverification` 用の再認証ヒントを返す。
  token 検証は `lib/convex/auth/clerkSessionTokenVerifier.ts` の
  差し替え可能な adapter に隔離し、内部 mutation には token ではなく
  Convex identity の `tokenIdentifier` / `subject` を渡す。退会処理の
  Clerk 削除 action は従来どおり同じファイルに置く。
- **failed の自動復旧**: Clerk ユーザー削除後（`identityDeletedAt` あり）に finalize が
  上限回数まで失敗して `failed` になると、本人は認証できず `retryAccountDeletion` を呼べない。
  そのため cron（6 時間毎、`recoverStrandedRequests`）が `failed` かつ `identityDeletedAt` ありの
  リクエストを `retryAccountDeletion` と同じ再開遷移（`resumeFailedAccountDeletion`）で
  再駆動する。対象は index `by_status_and_identity_deleted_at`（`status`, `identityDeletedAt`）で
  `failed` かつ `identityDeletedAt` が 14 日以内の行だけを直接読む（再試行可能な `failed` が大量にあっても対象が押し出されない）。
  読む候補は最大 200 件（`STRANDED_RECOVERY_CANDIDATE_CAP`）で、`updatedAt` 昇順（最後に触った時刻が古い順）に
  並べ替えて先頭 10 件を再駆動する。再駆動して再び `failed` に戻った行は `updatedAt` が新しくなり後ろへ回るため、
  失敗し続ける行が先頭を占有して他の行が 14 日の期限まで試行されない事態を防ぐ（新規 field なしのローテーション）。
  候補が 200 件を超えたら `console.error("Account deletion recovery saturated", ...)` で運用者に警告する。
  14 日を超えたものは別クエリで最大 20 件だけ `console.error("Account deletion recovery abandoned", ...)` で
  運用者に通知し（`expiredLogged` / `expiredTruncated` 付き）、再駆動はしない。`failed` のまま残るため
  運用者が対応するまで毎回再ログされる。`identityDeletedAt` 未設定の `failed` は本人の手動再試行対象で、読まず触らない。
  併せて `markDeletingIdentity` は Clerk 削除前の状態からのみ遷移し、
  古い scheduled run が `failed` を巻き戻して Clerk 削除を再実行しないようにした。一方 `markIdentityDeleted` は
  Clerk 削除の成功という取り消せない事実を記録するため、並行する古い action が `failed` / `retry_wait` 等へ進めていても
  `completed` と記録済み状態（`identity_deleted` / `finalization_retry_wait`）以外なら受け付け、`identityDeletedAt` を
  設定して `identity_deleted` へ進める（拒否すると本人は認証不能・自動復旧対象外で孤立するため）。
  `finalizeAccountDeletion` は finalize 可能な状態かつ全 purge が `completed` の場合のみユーザー行を削除する。
- **状態遷移・エラー文言・メール payload/dedupe キー・子ジョブ生成の冪等性は
  不変**。internal endpoint 名と戻り値も維持する。

`systemAdmin`（管理コンソール系）も同じハイブリッド方針で 4 層へ移行済み。

- **既存純粋関数の維持**: `environment`（`APP_DISPLAY_ENV` による表示用環境ラベル解決。fail-closed 系の実行モード `APP_ENV` の allow-list 判定は `lib/domain/common/appEnv.ts` へ分離し、`lib/convex/email/emailProvider.ts` も同じ判定を使い、`development` のときだけ mock にする。未設定・不正値は送信せず `configuration_error` で失敗させる）・`groupDeletion`
  （エラーカテゴリ sanitize）・`membershipOperation`（操作 shape 検証）・
  `reason`（理由正規化）は既に `lib/domain/systemAdmin/` に存在するためそのまま
  利用し、検索クエリ正規化・SHA-256 ハッシュ・ページ件数検証を `searchQuery`、
  systemAdmins/auditLogs/notifications のレコード型とポート、および検索面の
  `SystemAdminSearchStore` を追加した。
- **ポート**: `SystemAdminStore`（Reader 分離）・`SystemAdminAuditLogStore`
  （Reader 分離・8 系統のインデックス選択はアダプタ側）・
  `SystemAdminNotificationStore`・`SystemAdminSearchStore`（検索インデックス・
  normalizeId・created_at ページネーションを隔離）。groups/accountDeletion 側の
  既存ポート（`UserDirectory`・`GroupReadRepository`・`GroupMembershipRepository`・
  `GroupInvitationRepository`・`GroupDeletionJobReader`・
  `GroupDeletionWorkflowService`・`AccountDeletionRequestReader`）を再利用し、
  `UserDirectoryRead.findByDocId`・`GroupUserRecord` の createdAt/updatedAt・
  `GroupDeletionJobReader.paginate` のみ拡張した。
- **ユースケース**（`lib/usecase/systemAdmin/`）: `requireSystemAdminActor` 認可
  ゲート、管理者コンテキスト/一覧/監査一覧、grant/revoke/bootstrap/recover、
  メンバーシップ 5 操作・ロール 2 操作・ownerless 復旧、検索 4 件
  （監査 insert つき）、pending 招待 3 件、削除ジョブ一覧/再開を提供する。
- **プレゼンテーション**: `convex/systemAdmin*.ts` は endpoint 定義のみを持ち、
  ctx.db/ctx.scheduler の直接アクセスはゼロ。action 公開入口の事前認可は
  `convex/lib/systemAdminAuth.ts` が `requireSystemAdminActor` へ委譲する。
  `systemAdminPendingInvitationAction.ts` は `"use node"` の Clerk 連携 action として据え置き。
- **監査フィールド・通知 dedupe キー（`auditId:recipientUserId` /
  `auditId:user:...` / `auditId:email:...`）・payloadJson・エラー文言・
  発生順序は不変**。

`lineWebhook`（LINE webhook 受信・案内/サマリ応答・画像処理・cleanup）も同じ
ハイブリッド方針で 4 層へ移行済み。

- **純粋関数**（`lib/domain/lineWebhook/`）: `payload`（payload 解析・
  `LineWebhookPayloadError`）・`signature`（HMAC-SHA256 署名検証）・
  `claimPlanning`（active link 一意性判定・イベント/ジョブ項目組み立て）・
  `reply`（skip 理由・完了ジョブの応答文写像と
  `LINE_UNLINKED_GUIDANCE_MESSAGE` の正本）。
- **ポート**: `LineWebhookEventStore`/`LineImageJobStore`（Reader 分離）・
  `LineAccountLinkReader`・`LineWebhookUserReader`（画像外部 API 同意）・
  `LineActiveGroupResolver`（groups membership カーネルへ委譲）・
  `LineSummaryDataReader`（receipts 側の既存 adapter 関数へ委譲）・
  `LineWebhookScheduler`（mutation 側予約）。action 側は ctx.runQuery/
  runMutation/scheduler を抽象化したランナーポート群（`actionRunner.ts`）を定義する。
- **ユースケース**（`lib/usecase/lineWebhook/`）: `claimEvents`（dedupe・
  delivery 分岐・原子予約）・`cleanupOldEvents`・`loadImageProcessingContext`・
  `buildSummaryReply`・画像ジョブ遷移（skipped/drafted/failed）・
  `sendUnlinkedGuide`・`sendSummaryReply`・`buildLinkedImageReply`/
  `processLinkedImage`（リトライ規則を含む）。
- **インフラ**（`lib/convex/lineWebhook/`）: 各ポートの Convex 実装、
  LINE Messaging API / Rich Menu クライアント（`lineMessagingClient.ts` /
  `lineRichMenuClient.ts`）、action ランナー、deps 組み立て。
- **プレゼンテーション**: `convex/lineWebhook/*.ts` は endpoint 宣言・
  validator・互換 export シムのみ。`webhook.ts` は HTTP 境界（raw body・
  署名・payload 解析・413/401/400/200 応答）を担当し、mutation 呼び出しは
  `webhookIngress` アダプタへ隔離。ctx.db/ctx.scheduler の直接アクセスは
  プレゼンテーション層に残らない。
- **冪等性・dedupe・画像ジョブ遷移・リトライ上限/遅延・cleanup 保持日数/
  バッチサイズ・エラー文言・HTTP ステータスは不変**。endpoint 名・args・
  returns も維持する。

`lineLink`（LINE Login OAuth/PKCE・連携状態・TTL cleanup）も同じ方針で 4 層へ
移行済み。

- **純粋関数**（`lib/domain/lineLink/`）: 公開 feedback 写像、integration mode
  判定、ID token claims 検証、request claim/finalize と link 競合の判定。
- **ポート**: `LineLinkRequestStore`・`LineAccountLinkStore`・
  `LineLinkAuditLogStore`、action 側の内部 mutation bridge、request expiry scheduler、
  LINE provider client。
- **ユースケース**（`lib/usecase/lineLink/`）: OAuth開始/完了、request作成・claim・
  finalize・失敗記録・期限削除、状態照会・解除、E2E cleanup。
- **インフラ**（`lib/convex/lineLink/`）: Convexストア、scheduler、action runner、
  LINE token/verify API client、依存組み立て。lineWebhook側のintegration mode参照も
  presentation経由ではなく、このinfra境界を共有する。
- **プレゼンテーション**: `convex/lineLink/*.ts` はendpoint宣言・validator・認証境界・
  互換exportのみを持つ。OAuth endpoint/parameter、10分TTL、PKCE/nonce検証、
  active link競合・revoke順序、監査ログ、公開feedback、args/returnsは不変とする。

`receiptAnalysisJobs`（複数画像解析batch・AI draft世代管理・レビュー通知）も4層へ
移行済み。

- **純粋関数**（`lib/domain/receiptAnalysisJobs/`）: retry/cancel許可、batch完了状態、
  terminal通知判定、cleanup上限。batch/jobレコード型とstore/scheduler/actionポートを持つ。
- **ユースケース**（`lib/usecase/receiptAnalysisJobs/`）: batch/job作成・一覧・retry・cancel、
  解析attemptの開始/確定、世代競合時のdraft整理、processedCount/final status、
  AIレビュー通知、ユーザー単位cleanup、画像解析オーケストレーション。
- **インフラ**（`lib/convex/receiptAnalysisJobs/`）: Convex store/scheduler、
  receiptImageExtraction・aiExpenseDrafts・emailへのaction runner、Doc/Record変換。
- **プレゼンテーション**: `convex/receiptAnalysisJobs/*.ts` はendpoint・validator・
  group認可・互換handlerへ薄化する。expectedDraftId/updatedAt CAS、stale draft削除、
  1時間後通知、一覧/cleanup上限、エラー文言、args/returnsは不変とする。

`email`（transactionalメールジョブ・Resend送信・webhook・suppression・cleanup）も
4層へ移行済み。

- **純粋関数**（`lib/domain/email/`）: 終端status判定、送信失敗plan（retryable・
  maxAttempts・delay表）、新規jobフィールド構築、webhook payload抽出・鮮度比較・
  対象event type判定、cleanup cutoff/batch規則、status/suppression解決。
  job/suppression/webhookEventレコード型とstore/scheduler/runner/senderポートを持つ。
- **ユースケース**（`lib/usecase/email/`）: enqueue（payload検証・正規化・
  businessDedupeKey冪等・0ms schedule）、processEmailJob（終端/抑制/payload/
  送信結果の分岐とretry再予約）、processResendEvent（svixId dedupe・event記録・
  鮮度比較・status更新・suppression upsert・適用印）、reconcileResendEvents
  （送信結果保存と同じmutationで先着の未適用eventを照合・反映）、cleanup、suppression upsert、
  E2E用テストレコード削除。
- **インフラ**（`lib/convex/email/`）: 3テーブルのConvex storeとDoc/Record変換、
  scheduler、action/webhook向けrunQuery/runMutationブリッジ、Resend provider選択
  （APP_ENV/RESEND_API_KEY/RESEND_FROM_ADDRESS）、from解決、httpActionの
  event submitter、依存組み立て。
- **プレゼンテーション**: `convex/email/*.ts` はendpoint宣言・validator・
  HTTP境界（`svix-*`署名ヘッダ検証・status応答。`webhook-*`はフォールバック受理）・
  互換handlerのみ。endpoint名、args/returns、エラー文言、HTTP status、
  dedupe・retry間隔・30日保持・batch100・呼出順序は不変とする。

通知の宛先は caller が `users.email` から解決する。`users.email` はログイン時の
`upsertUser` が Clerk JWT の `email` claim から格納するため、Clerk JWT template
`convex` の `email` / `name` claim 設定が前提になる（詳細は
`docs/environment-variables.md` を参照）。email未保持ユーザーは enqueue 自体が
スキップされる。

`categories`（グループ共有カテゴリの CRUD・デフォルト seed・E2E cleanup）も
4層へ移行済み。既存の `lib/domain/categories/`（normalize・defaults・usability・
candidate・CategoryRepository port）を再利用し、endpoint 向けの完全形状と
ルールを追加した。

- **純粋関数**（`lib/domain/categories/`）: seed patch 判定（legacy色refresh・
  description補完）、上限検証、sortOrder 決定（max+1）、所有権検証、E2E prefix
  検証。完全形状の `CategoryStoreRecord` と `CategoryStore` ポートを持つ。
- **ユースケース**（`lib/usecase/categories/`）: seed（sortOrder 既存なら
  patch 判定・無ければ insert）、create（normalize・上限・sortOrder）、
  update/deactivate（ownership・patch・get返却）、listActive/listForSettings、
  E2E cleanup（prefix一致削除・ensure）。
- **インフラ**（`lib/convex/categories/`）: `CategoryStore` の Convex 実装
  （`createCategoryStore`）と query 用読み取り専用 `createCategoryReader`、
  Doc/Record 変換。既存 `createCategoryRepository`（usability 用最小ポート）は
  無変更で維持する。
- **プレゼンテーション**: `convex/categories/*.ts` は endpoint・validator・
  group認可・互換export（`*Handler`・`E2E_CATEGORY_NAME_PREFIX`・定数再export・
  `./normalize` ラッパ）のみ。endpoint名、args/returns、エラー文言、seed 分岐、
  上限判定、E2E挙動は不変とする。

`users`（Clerk認証由来のプロフィール upsert・consent・
weekly settings・internal user lookup）も4層へ移行済み。既存の
`lib/domain/users/`（clerkProfile・displayName・email）と
`lib/domain/week/weekDates.ts` を再利用し、endpoint 向けのストアポートと
フィールド構築ルールを追加した。

- **純粋関数**（`lib/domain/users/`）: `store.ts`（`UserRecord`・`UserStore`
  ポート）と `rules.ts`（identity 由来の insert/patch フィールド構築・
  displayName 解決・User not found 検証）。
- **ユースケース**（`lib/usecase/users/`）: upsertUser（insert/patch 分岐）、
  consent（既設定時刻を保持する冪等 patch）、updateWeeklyDays（weeklyEndDay は開始曜日から導出）、
  getUserProfile/getReceiptImageConsent、internal upsert/getUserIdByEmail/
  getUserById/clearUserMonthlyIncome、共有 `getWeeklyStartDayForUser`。
- **インフラ**（`lib/convex/users/`）: `UserStore` の Convex 実装
  （`createUserStore`）と query 用読み取り専用 `createUserReader`、
  Doc/Record 変換。by_token_identifier・by_email インデックス利用を隔離する。
- **プレゼンテーション**: `convex/users/*.ts` は endpoint・validator・
  `requireAuthenticatedUserId` 等の認証境界・互換export（`*Handler`）のみ。
  `weeklySettings.ts` は他ドメイン向け共有 helper の薄い委譲を維持する。
  endpoint名、args/returns、エラー文言、undefined クリア挙動、consent 冪等性、
  internal upsert の email trim+小文字化（空文字保持）は不変とする。

`weekSessions`（週次セッションの get-or-create・E2E reset）も4層へ移行済み。週の日付計算は既存 `lib/domain/week/weekDates.ts`
を再利用する。

- **純粋関数**（`lib/domain/weekSessions/`）: `store.ts`（`WeekSessionRecord`・
  `WeekSessionStore` ポート）と `rules.ts`（
  新規 draft フィールド構築、reset patch（reviewMemo を undefined で明示クリア）、
  retrieve 失敗検証）。
- **ユースケース**（`lib/usecase/weekSessions/`）: getOrCreate（既存返却・無ければ
  insert→get）、reset（`{reset}` 返却）。
- **インフラ**（`lib/convex/weekSessions/`）: `WeekSessionStore` の Convex 実装
  （`createWeekSessionStore`）と query 用 `createWeekSessionReader`、Doc/Record 変換。
  by_group_id_and_week_start_date インデックス利用を隔離する。
- **プレゼンテーション**: `convex/weekSessions/*.ts` は endpoint・validator・
  `requireGroupMembership` 認可・互換export（`*Handler`）のみ。current 版は
  membership → 週開始曜日取得 → 指定週 handler へ委譲する既存の呼出順序を維持する。
  endpoint名、args/returns、エラー文言、Doc 返却形状、patch キー構成は不変とする。

`receiptImageExtraction`（レシート画像抽出 action）も4層へ移行済み。OpenAI client・
OpenAI 応答 envelope の取り出し・mock 結果は `lib/convex/receiptImageExtraction/` にあり、
リクエスト構築（プロンプト・JSONスキーマ・カテゴリ正規化）と抽出結果の業務契約は
`lib/domain/receiptImageExtraction/` へ統合済み。

- **純粋関数**（`lib/domain/receiptImageExtraction/`）: 既存 `mode.ts` に加え、
  `rules.ts`（imageDataUrl 検証、抽出計画解決: mode → real は production 限定 →
  mock → OPENAI_API_KEY 必須、グループ選択・同意検証）と `ports.ts`（環境読み取り・
  mock/real extractor ポート）、
  `extractionRequest.ts`（抽出リクエスト構築: `ReceiptCategoryHint`/`CategoryInput` 型、
  BiDi制御文字 sanitize・重複排除 `normalizeCategories`、プロンプト構築
  `buildReceiptExtractionPrompt`、JSONスキーマ `buildReceiptExtractionJsonSchema`、
  リクエストボディ `buildOpenAIReceiptExtractionRequestBody`）、
  `extractionResult.ts`（抽出結果の業務契約の正本: `ExtractReceiptFieldsResult`・
  `ExtractReceiptItemResult`・`ExtractedReceiptTaxSummary`・`ExtractionConfidence`・
  `ReceiptItemTaxRatePercent` 等。`ExtractedReceiptTaxSummary` は解釈前の抽出値で、
  `status`/`reasons` 等を持つ解釈後契約の `ExtractedTaxSummary`
  （`lib/domain/receipt/tax/types.ts`）とは別名にして区別する。税率・amountBasis・
  行種別・観測行・マーカー定義は `lib/domain/receipt/**` の正本を参照し、
  同じ型は複製しない）。
  OpenAI モデルは `RECEIPT_EXTRACTION_OPENAI_MODEL`（現在 `gpt-6-luna`）、
  reasoning 設定は `RECEIPT_EXTRACTION_REASONING`（`effort: "none"` 固定）の
  定数で一元管理し、環境変数では切り替えない。
- **応答境界**: OpenAI Responses API の envelope（`output → message → output_text`
  の取り出しと JSON.parse）は infra の
  `lib/convex/receiptImageExtraction/parseExtraction.ts` が担い、業務 payload の
  検証・日付補正・明細正規化は `lib/domain/receipt/extraction.ts` の
  `parseExtractionPayload` が担う。`parseOpenAIResponse` wrapper の成功・失敗契約
  （ConvexError への変換と文言・判定順序）は不変。
  `lib/convex/receiptImageExtraction/types.ts` は `OpenAIResponsesApiResponse`・
  extractor 引数（`ExtractReceiptFieldsArgs`・`OpenAIReceiptExtractorArgs`）などの
  adapter 固有型のみを所有し、業務型は domain 正本を再exportする。
  `lib/domain/dependencyDirection.test.ts` が lib/domain → convex 参照の
  逆依存再導入を検査する。
- **ユースケース**（`lib/usecase/receiptImageExtraction/`）: `extractReceiptFields`
  （検証 → 計画 → mock/real）。
- **インフラ**（`lib/convex/receiptImageExtraction/extractorDeps.ts`）: process.env を
  呼出時に読む環境スナップショットと、`getMockResult`/`callOpenAIReceiptExtractor` の合成。
- **プレゼンテーション**: `convex/receiptImageExtraction/extraction.ts` は
  `requireAuthenticatedUserId`・互換export（`extractReceiptFieldsFromImage`・
  `extractReceiptFieldsHandler`・型/関数再export）のみ。ドメインエラーだけを
  ConvexError へ変換し、判定順序と全エラー文言は不変とする。

`aiExpenseDrafts` のレビュー明細置換（`replaceDraftItemsForReview`）は、infra に混在
していた業務ルールを `lib/domain/aiExpenseDrafts/` へ分離済み。

- **純粋関数**: `reviewItemReplace.ts`（明細上限100、itemId 重複/所属検証、previous
  からの税関連フィールド継承を含む置換明細フィールド構築、エラー文言変換）と
  `reviewCategory.ts`（レビュー用カテゴリ利用可否: 不在/他グループ・非アクティブ）。
- **ユースケース**: `assertActiveCategoryForDraft` は `reviewCategory.ts` へ委譲する。
- **インフラ**: `lib/convex/aiExpenseDrafts/reviewValidation.ts` は既存明細取得（または
  既読データの流用）・差分適用と Doc/Fields 変換のみを担う。Database I/O 削減のため
  全件削除＋再 insert ではなく差分更新（変わった明細だけ patch・増えた明細は insert・
  消えた明細は delete）とし、判定順序（上限 → 取得 → ID 検証 → 不在分 delete →
  各明細で名前/金額 → カテゴリ → 差分 patch/insert）と文言は不変とする。明細の
  `_id` は保持される。

`receipts` 集計の新旧形式フォールバック判定も `lib/domain/receipt/legacyFallback.ts`
へ分離済み。

- **純粋関数**: 種別フィルタ（receipts の `type` 未設定は支出扱い）、週収入の3値判定
  （new / none / legacy）、月・年集計での旧形式取得要否、`mapAggregationEntries`
  （種別ごとに独立フォールバック・categoryId 欠落エラー）、`groupDocsByMonth`、
  `resolveYearRange`。
- **インフラ**: `lib/convex/receipts/spendingEntries.ts` はインデックス取得・上限
  チェック・enrichment 取得と ConvexError 変換のみを担い、フォールバック条件・
  receipts 取得回数・文言は不変とする。

`aiExpenseDrafts` の作成（抽出結果 → 下書き）も `lib/domain/aiExpenseDrafts/createFromExtraction.ts`
へ分離済み。

- **純粋関数**: 分類 → AI 値スナップショット → ユーザー上書き適用 → 下書き insert
  フィールド構築（`receiptInterpretation` に AI 値を保持、`rawObservation` は行指定時のみ）、
  明細 insert フィールド構築、失敗下書き構築（failed / unknown / parse_failed）、
  カテゴリ所属判定（未指定は検証不要）。カテゴリ ID は総称型で永続化層の ID をそのまま通す。
- **インフラ**: `lib/convex/aiExpenseDrafts/createFromExtraction.ts` は group 認可解決・
  カテゴリ取得・insert / get と ConvexError 変換のみを担い、判定順序と文言は不変とする。

`aiExpenseDrafts` の税再解釈の永続化も `lib/domain/aiExpenseDrafts/taxInterpretationPlan.ts`
へ計画算出を分離済み。

- **純粋関数**: 適格性判定（不在 → 他グループ → 金額/税サマリ欠落。decisionOverride
  があれば税サマリ無しでも許可）、receiptTotalSource 解決（保存済み候補から amountYen
  一致の source、3値外は ai_estimate）、裏付け候補の除外、`planDraftTaxInterpretation`
  （再解釈 → 税/非税レビュー理由統合 → 再分類 → status → 明細 patch 配列＋下書き patch）。
  totalOnly は税詳細を無視して分類する。
- **インフラ**: `lib/convex/aiExpenseDrafts/persistTaxInterpretation.ts` は下書き/明細の
  取得・patch・再取得と ConvexError 変換のみを担い、判定順序・patch フィールド・文言は
  不変とする。

`expenseSearch`（履歴検索）の検索オーケストレーションも `lib/usecase/expenseSearch/searchExpenses.ts`
へ分離済み。

- **純粋関数**: `lib/domain/expenseSearch/searchResult.ts`（`ExpenseSearchReceipt` /
  `ExpenseSearchResult` 型、`emptySearchResult`、`collectCategoryIds`（収入グループ除外・
  重複排除）、`mapHistoryGroupToItems`（カテゴリ名 fallback「不明」・色 fallback
  「#AAB7C4」）、`ExpenseSearchDomainError`）。既存 `analytics.ts` / `filter.ts` の
  集計・フィルタ・ページング・前期間算出はそのまま利用する。
- **ユースケース**: `searchExpenses` はストアポート経由で、フィルタ検証 → カテゴリ
  所有権チェック（他グループなら空結果）→ 履歴読込 → グルーピング/フィルタ →
  初回ページのみ前期間読込・比較 → カテゴリ情報 → 集計 → ページング → 項目マッピング
  を逐語移植した順序で実行する。
- **インフラ**: `lib/convex/expenseSearch/searchExpenses.ts` は `requireGroupMembership`、
  `ctx.db` 取得（カテゴリ・履歴・カテゴリ情報）と `ExpenseSearchDomainError` の
  ConvexError 変換のみを担い、戻り値 shape・エラー文言・truncated 伝播は不変とする。

`groups` の Clerk 招待オーケストレーション（`inviteMember` / `cancelPendingGroupInvitation`）も
`lib/usecase/groups/clerkInvitationActions.ts` へ分離済み。

- **純粋関数**: `lib/domain/groups/invitationFlow.ts`（`ClerkInvitationDomainError`、
  グループ前提検証（未選択・非オーナー）、招待メール正規化、招待レコード入力構築）。
  リダイレクトURL・Clerk パラメータの純粋ルールは既存 `lib/domain/groups/clerkInvitations.ts`
  をそのまま利用する。
- **ユースケース**: グループ解決 → オーナー検証 → 認証ユーザー解決 → メール正規化 →
  トークン/リダイレクト生成 → ローカル予約 → Clerk 招待 → 失敗時の補償削除（warnして元
  エラー再送出）→ `clerkInvitationId` 追記、および取消時の revoke ループ（個別失敗は warn
  して継続）をストア/サービスポート経由で実行する。
- **インフラ**: `lib/convex/groups/clerkInvitationLib/inviteActions.ts` は
  runQuery/runMutation ブリッジ・`getClerkClient`（CLERK_SECRET_KEY）・
  `ClerkInvitationDomainError` の ConvexError 変換のみを担い、ハンドラ公開シグネチャ
  （ctx, args, deps）・エラー文言・console.warn 内容は不変とする。

`aiExpenseDrafts` の支出エントリ調整（`reconcileDraftExpenseEntries`）も
`lib/domain/aiExpenseDrafts/reconcileExpenseEntriesPlan.ts` へ計画算出を分離済み。

- **純粋関数**: `planExpenseEntryReconciliation`（既存100件上限、再利用選択
  （カテゴリ一致 → 未保持の先頭）、patch/insert フィールド構築、memo の非対称条件
  （patch は memoUpdate 指定時にキー含有・insert は value 指定時のみ）、削除対象算出）。
- **インフラ**: `lib/convex/aiExpenseDrafts/reconcileExpenseEntries.ts` は既存エントリ
  取得・各op適用前のカテゴリ検証委譲・patch/insert/delete 適用・結果ID順序維持と
  `ReconcileExpenseEntriesDomainError` の ConvexError 変換のみを担う。

`receipts` の集計ハンドラ群（週次・4週・月次・年次サマリ）も
`lib/usecase/receipts/summaries.ts` へオーケストレーションを分離済み。

- **純粋関数**: `lib/domain/receipt/summaryEntries.ts`（`SummaryReceiptEntry` 型と
  `mapSpendingEntryToSummaryReceipt`。カテゴリ名 fallback「不明」・色 fallback
  「#AAB7C4」）。既存 `summary.ts` / `yearlySummary.ts` /
  `weekDates.ts` の集計・週算出はそのまま利用する。
- **ユースケース**: `SummaryStore` ポート経由で週/月/年のエントリ取得・前週算出・
  4週反復（降順取得→昇順反転）・カテゴリ情報取得・応答組立を行う。
  `prevWeekTotalAmountYen` の null 化（前週0件時）・4週 `weekCount`（0円週除外）・
  月次 `netAmountYen`（収入-支出）の算出もここに置く。
- **インフラ**: `lib/convex/receipts/summaryLib/summaryStore.ts` が `SummaryStore` を
  `ctx.db` / `spendingEntries` アダプタへ橋渡しする。`week.ts` / `monthly.ts` /
  `yearly.ts` の各ハンドラは `requireGroupMembership` と
  `normalizeMonth`/`normalizeYear` → `ConvexError("Invalid month"/"Invalid year")`
  の変換のみを担い、公開ハンドラ名・戻り値型・エラー文言は不変とする。
  `buildCategoryInfoMap` は `categoryAggregation.ts` の DB アダプタとして維持する。

`spendingEntries` のソース選択とレシートグループエンリッチメントの判定も
domain へ分離済み。

- **純粋関数**: `lib/domain/receipt/legacyFallback.ts` の
  `resolveSpendingEntriesSource`（新形式の支出エントリ有無で new/legacy）と
  `lib/domain/receipt/spendingEntry.ts` の `buildReceiptEnrichmentMaps`
  （sourceDocument/aiExpenseDraft のグループ所有権フィルタ、明細の
  `categoryId && itemName` 有効項目フィルタ、参照map構築）。
- **インフラ**: `lib/convex/receipts/spendingEntries.ts` は期間クエリ・上限チェック
  （`MAX_DATE_RANGE_ENTRIES`/`MAX_YEAR_RANGE_ENTRIES`）・`ctx.db` 一括取得・
  ConvexError 変換のみを担い、新形式時はエンリッチメント付き新エントリ、
  無ければ旧 receipts+`addLegacyReceiptGroups` への分岐順は不変とする。

`expenseSearch` の履歴ロードの合成規則も `lib/domain/expenseSearch/searchEntries.ts`
へ分離済み。

- **純粋関数**: `dedupeSearchEntries`（`recordType:_id` キーのみで重複排除。
  日付・金額・名称での推測dedupeは行わない）、`partitionExpenseEntriesByKind` /
  `partitionReceiptsByKind`（種別振り分け。旧レシートの type 未設定は支出扱い）、
  `mergeSearchEntrySources`（新形式を先に結合してdedupe）。
- **インフラ**: `lib/convex/expenseSearch/loadSpendingEntries.ts` は新旧sourceの
  並列取得・`SEARCH_MAX_RECORDS` 上限と `truncated` 判定・エンリッチメント/
  マッピングアダプタ呼出のみを担い、公開シグネチャ・戻り値・truncated 伝播は
  不変とする。

`groups` の stale 招待判定も `lib/domain/groups/groupInvitation.ts` へ分離済み。

- **純粋関数**: `assessGroupInvitationStaleness`（pending→stale、revoked/expired→keep、
  accepted+`acceptedByUserId` 無し→stale、accepted+有り→check_membership）。
- **インフラ**: `lib/convex/groups/invitationHandlers/staleCleanup.ts` はメール一致
  フィルタ・index クエリ（email→status 収集順）・check_membership 時のみ membership
  参照・`status: "revoked"` patch ループのみを担い、公開シグネチャは不変とする。

`aiExpenseDrafts` の `receiptUserOverride` スナップショット永続化も domain へ分離済み。

- **純粋関数**: `lib/domain/aiExpenseDrafts/receiptDataContract.ts` の
  `snapshotReceiptDraftValues`（draft・明細のフィールド射影。warnings 未設定は
  空配列へ正規化）と `buildReceiptUserOverride`（fields の和集合マージ・
  税判定更新時の全体設定の軸の記録置換・`source: "user"` 組立）。
- **インフラ**: `lib/convex/aiExpenseDrafts/receiptDataContract.ts` は draft 取得
  （`draft`/`items` 引数による既読データの流用可）・所有権チェック（`groupId` 不一致
  または不存在で Error・文言維持）・明細 `by_group_id_and_draft_id` asc take(100)・
  patch・patch 適用済み結果のメモリ組立のみを担い、
  `persistReceiptUserOverrideSnapshot` / `snapshotReceiptDraftValues` /
  `resetReceiptToAiInterpretationHandler` の公開シグネチャは不変とする。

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

ルート定義の正本は `src/router.tsx`（E2E専用ルートは `src/routing/e2eRoutes.tsx`）。

| パス                           | 画面               | 目的                                       |
| ------------------------------ | ------------------ | ------------------------------------------ |
| `/`                            | ダッシュボード     | 今週の支出、カテゴリ別支出、入力状態を確認する |
| `/welcome` | 最初の1件 | グループ作成後の初回体験として最初の支出を1件記録する |
| `/weeks/current/input`         | 今週のレシート入力 | レシートを連続入力する                     |
| `/weeks/:weekStartDate`        | 週次サマリー       | 指定週の集計、支出一覧を確認する           |
| `/months/:month` | 月次サマリー | 月間収支、カテゴリ別支出、カレンダーと明細を確認する |
| `/years/:year` | 年次サマリー | 年間収支と月別推移を確認する |
| `/search` | 履歴検索 | 支出・収入を条件で検索し、集計・比較する |
| `/settings/line/callback` | LINE連携コールバック | WebユーザーとLINEアカウントの連携を完了する |
| `/settings`                    | 設定               | 設定画面。構成の正本は `docs/ui-ux-design.md` 5.4 節 |
| `/export` | データの書き出し | 期間と種別を指定して支出・収入をCSVでダウンロードする |
| `/categories`                  | 設定               | `/settings` と同じ設定画面への互換ルート   |
| `/group/setup`                 | グループ作成       | グループ未所属ユーザーが家族グループを作成する |
| `/group/select`                | グループ選択       | 複数所属ユーザーが表示対象グループを選ぶ     |
| `/group/invitations/accept`    | 招待受け入れ       | Clerk招待後にアプリ側の所属追加を完了する   |
| `/invitations/accept` | システム招待受け入れ | システム管理者からの招待を受け入れる（`GroupRouteGuard` の外） |
| `/group/delete/status/:jobId`  | グループ削除状況   | original requesterが非同期削除の状態確認・再開を行う |
| `/privacy`                     | プライバシーポリシー | 認証不要で閲覧する                         |
| `/terms`                       | 利用規約           | 認証不要で閲覧する                         |
| `/maintenance`                 | メンテナンス       | 認証不要でメンテナンス表示する             |
| `/sso-callback`                | 認証コールバック   | Clerk SSO後のコールバックを処理する         |
| `/__e2e__/ai-expense-queue`    | E2E専用画面        | 開発時または release candidate E2E build のみAI支出下書きキューを検証する     |
| `/__e2e__/input-workbench`     | E2E専用画面        | 開発時または release candidate E2E build のみ入力ワークベンチのレイアウトを検証する |
| `/__e2e__/ai-expense-queue-expense-entries` | E2E専用画面 | 開発時または release candidate E2E build のみ expenseEntries 登録を検証する |
| `/__e2e__/group-invitation-profile-form` | E2E専用画面 | 開発時または release candidate E2E build のみ招待後プロフィール入力フォームを検証する |
| `/guide` | 使い方 | アプリ内ガイドを表示する |
| `/updates` | 更新履歴 | ユーザー向け更新履歴を表示する |
| `/settings/account/delete` | アカウント削除 | アカウント削除をリクエストする |
| `/settings/account/delete/status` | アカウント削除状況 | 非同期アカウント削除の状況を確認する |
| `/admin` | システム管理者画面 | ユーザー・グループ検索、詳細、監査ログ、権限管理、削除失敗復旧など（`SystemAdminRouteGuard`） |

現行コードには `/sign-in`、`/weeks/:weekStartDate/review` の個別ルートはない。
サインイン画面は `App.tsx` の未認証表示で扱う。振り返りメモとセッション完了UIは表示せず、
既存データ互換のためバックエンドのフィールドとmutationだけを維持する。

## 8. データ設計

家計簿の中心データは `expenseEntries` に寄せ、入力元原本は `sourceDocuments` を正本とする。
`receipts` は既存データ互換のため当面残す。これらの詳細な schema と互換方針は
21 節も参照。

### 8.1 users

| 項目                                      | 型                | 説明                                           |
| ----------------------------------------- | ----------------- | ---------------------------------------------- |
| userId                                    | string            | `UserIdentity.tokenIdentifier`                 |
| displayName                               | string            | 表示名                                         |
| email                                     | string (optional) | メールアドレス                                 |
| activeGroupId                             | Id<"groups"> (optional) | 表示対象のグループ。複数所属時の選択に使い、そのグループの削除時は解除する |
| monthlyIncome                             | number (optional) | 月収入。実装状況は `docs/current-implementation.md` 10節を参照する |
| weeklyStartDay                            | number (optional) | 週の開始曜日（0=日曜、1=月曜）。未設定は月曜   |
| weeklyEndDay                              | number (optional) | 週の終了曜日（0=日曜、1=月曜）。weeklyStartDay の6日後として自動算出・保存。未設定は weeklyStartDay 未設定時の日曜 |
| receiptImageExternalApiConsentAcceptedAt  | number (optional) | レシート画像を外部APIへ送信することへの承認時刻 |
| notificationPreferences                   | object (optional) | ユーザーごとの通知設定（validator は `convex/notifications/model.ts` の `notificationPreferencesValidator`） |
| createdAt                                 | number            | 作成日時                                       |
| updatedAt                                 | number            | 更新日時                                       |

### 8.2 receipts

| 項目          | 型                | 説明                           |
| ------------- | ----------------- | ------------------------------ |
| groupId       | Id<"groups">      | 家計データの所有境界となるグループID |
| date          | string            | 入出金日。`YYYY-MM-DD`         |
| type          | `expense` / `income` (optional) | 種別。未設定は既存互換で支出扱い |
| shopName      | string (optional) | 店名。支出で使う               |
| bankName      | string (optional) | 銀行名。収入で使う             |
| amountYen     | number            | 金額。日本円の整数             |
| categoryId    | Id<"categories">              | カテゴリID（schema 上は必須。収入レコードは互換層として残存） |
| memo          | string (optional) | 任意メモ                       |
| weekStartDate | string            | 所属週の開始日。`YYYY-MM-DD`   |
| createdAt     | number            | 作成日時                       |
| updatedAt     | number            | 更新日時                       |

### 8.3 weekSessions

| 項目            | 型                    | 説明                           |
| --------------- | --------------------- | ------------------------------ |
| groupId         | Id<"groups">          | 家計データの所有境界となるグループID |
| weekStartDate   | string                | 週開始日                       |
| weekEndDate     | string                | 週終了日                       |
| reviewMemo      | string (optional)     | 振り返りメモ                   |
| status          | `draft` / `completed` | セッション状態                 |
| createdAt       | number                | 作成日時                       |
| updatedAt       | number                | 更新日時                       |

### 8.4 categories

| 項目      | 型      | 説明                           |
| --------- | ------- | ------------------------------ |
| groupId   | Id<"groups"> | 家計データの所有境界となるグループID |
| name      | string  | カテゴリ名                     |
| color     | string  | 表示色                         |
| isActive  | boolean | 新規入力で利用可能か           |
| sortOrder | number  | 表示順                         |
| createdAt | number  | 作成日時                       |
| updatedAt | number  | 更新日時                       |

### 8.5 aiExpenseDrafts

支出AI登録では、AI解析結果を既存 `receipts` に直接保存せず、未確定の下書きとして
`aiExpenseDrafts` に保存する。下書きも家計データと同じくグループ所有データであり、
`groupId` を保存する。query/mutation/action ではクライアントから渡された `userId` を
信用せず、サーバー側で取得した認証ユーザーの active group と下書きの `groupId` が一致することを確認する。

| 項目                | 型                                                                 | 説明                                  |
| ------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| groupId             | Id<"groups">                                                       | 家計データの所有境界                  |
| sourceType          | `image_upload`                                                     | 下書きの作成元                        |
| status              | `queued` / `analyzing` / `ready` / `needs_review` / `failed` / `registered` | AI処理と登録の状態                    |
| documentType        | `receipt` / `convenience_payment` / `unknown`                      | 書類種別                              |
| imageFileName       | string (optional)                                                  | レシート画像ファイル名（既存 dev 下書き互換） |
| shopName            | string (optional)                                                  | レシート上の店名                      |
| paymentPlace        | string (optional)                                                  | 実際に支払った場所                    |
| payeeName           | string (optional)                                                  | お金の行き先                          |
| paymentPurpose      | string (optional)                                                  | 支払内容                              |
| date                | string (optional)                                                  | 支出日。`YYYY-MM-DD`                  |
| amountYen           | number (optional)                                                  | 合計金額。日本円の整数                |
| taxSummaries        | array (optional)                                                   | 税率別集計。各要素は `taxRatePercent`/`taxMode`/`taxableAmountYen`/`taxableAmountBasis`/`taxYen`/`taxIncludedAmountYen`/`roundingMethod`/`confidence`/`warnings`/`status`/`reasons` を含む |
| markerDefinitions   | array (optional)                                                   | レシート印字に含まれる税記号・マーカーの定義 |
| categoryId          | Id<"categories"> (optional)                                        | 登録候補カテゴリ                      |
| confidence          | object                                                             | 主要フィールドごとのAI信頼度          |
| warnings            | string[] (optional)                                                | 解析時の警告                          |
| reviewReasons       | fixed enum array                                                   | 確認が必要な理由                      |
| registeredReceiptId | Id<"receipts"> (optional)                                          | 旧登録経路の保存済みデータ用。主導線では未設定 |
| createdAt           | number                                                             | 作成日時                              |
| updatedAt           | number                                                             | 更新日時                              |

`reviewReasons` は文字列自由入力ではなく、UI表示と分類ロジックで扱える固定 enum とする。
値は `low_confidence`、`missing_required_field`、`ambiguous_document_type`、
`ambiguous_category`、`multiple_categories`、`user_confirmation_required`、
`amount_mismatch`、`parse_failed` とする。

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

| 項目                 | 型                          | 説明                                           |
| -------------------- | --------------------------- | ---------------------------------------------- |
| groupId              | Id<"groups">                | 家計データの所有境界                             |
| draftId              | Id<"aiExpenseDrafts">       | 親下書きID                                     |
| itemName             | string                      | 明細名                                         |
| amountYen            | number                      | 編集用金額。値引き明細のみ負数                   |
| printedAmountYen     | number (optional)           | レシート印字額                                 |
| amountBasis          | enum (optional)             | `tax_included` / `tax_excluded` / `unknown`    |
| taxRatePercent       | 0 / 8 / 10 / null (optional) | 税率                                        |
| markers              | string[] (optional)         | 印字上の税マーカー一覧（複数可）               |
| taxMarker            | string (optional)           | 印字上の税マーカー（単一、互換）               |
| allocatedTaxYen      | number (optional)           | 按分税額                                       |
| normalizedAmountYen  | number (optional)           | 登録用正規化金額                               |
| taxResolutionStatus  | `resolved` / `unresolved` (optional) | 税情報の解決状態                               |
| taxResolutionSource  | enum (optional)             | `item_explicit` / `single_summary` / `summary_reconciliation` / `remaining_summary` / `marker_reconciled` / `paid_total_reconciliation` |
| taxReviewReasons     | string[] (optional)         | 税関連の確認・警告理由                         |
| quantity             | number (optional)           | 数量                                           |
| unitPriceYen         | number (optional)           | 単価                                           |
| categoryName         | string (optional)           | AI が返したカテゴリ名                          |
| categoryId           | Id<"categories"> (optional) | 明細候補カテゴリ                               |
| confidence           | object                      | 明細フィールドごとのAI信頼度                   |
| warnings             | string[] (optional)         | 明細単位の税・金額警告                         |
| createdAt            | number                      | 作成日時                                       |
| updatedAt            | number                      | 更新日時                                       |

登録時は `normalizedAmountYen` を優先し、未設定時は `amountYen` を使う。税額集計行（例: 消費税計）は明細として登録しない。

## 9. Convex index設計

全テーブルの index の正本は `convex/schema.ts`。この表は、ユーザー・グループ・家計データのテーブルについて index と用途の対応を示す。LINE連携・メール・通知・アカウント削除・グループ削除ジョブ・システム管理者のテーブルは `convex/schema.ts` を参照する（システム管理者の監査ログは `docs/system-admin-authorization.md` にも載せている）。グループ削除の purge が各テーブルで使う index は `lib/convex/groupDeletion/convexGroupPurgeStore.ts` にある。

| テーブル     | index                                     | 用途                                               |
| ------------ | ----------------------------------------- | -------------------------------------------------- |
| users        | `by_token_identifier`                     | `UserIdentity.tokenIdentifier`からユーザーを取得   |
| users        | `by_email` | メールアドレスからユーザーを取得（招待・システム管理者の検索等） |
| users        | `by_created_at` | 作成日時順の一覧（システム管理者のユーザー検索） |
| groups       | `by_created_at` | 作成日時順の一覧（システム管理者のグループ検索） |
| groupMembers | `by_user_id` | ログイン中ユーザーの所属グループ取得 |
| groupMembers | `by_group_id` | グループのメンバー一覧取得 |
| groupMembers | `by_group_id_and_user_id` | 所属重複確認・削除対象確認 |
| groupMembers | `by_user_id_and_role` | ユーザーのロール別の所属取得（owner として持てるグループ数の確認） |
| groupMembers | `by_group_id_and_role` | グループ内のロール別メンバー取得 |
| groupInvitations | `by_token` | 招待受け入れ時のトークン検証 |
| groupInvitations | `by_group_id` | グループの招待一覧（グループ削除の purge） |
| groupInvitations | `by_email` | メールアドレス宛ての招待取得（システム管理者の検索） |
| groupInvitations | `by_group_id_and_email` | 同じグループ・同じメールの招待の重複確認・掃除 |
| groupInvitations | `by_group_id_and_status` | pending 招待の一覧・取り消し |
| receipts     | `by_group_id_and_week_start_date`          | 指定グループ、指定週の支出取得                     |
| receipts     | `by_group_id_and_date`                     | 指定グループ、期間指定の支出取得                   |
| receipts     | `by_group_id_and_shop_name`                | 店名候補、カテゴリ推定                             |
| receipts     | `by_group_id_and_created_by_user_id` | 作成者別の取得（E2Eテストデータの掃除） |
| weekSessions | `by_group_id_and_week_start_date`          | 指定グループ、指定週のセッション取得               |
| categories   | `by_group_id_and_is_active_and_sort_order` | 有効カテゴリの表示                                 |
| categories   | `by_group_id_and_sort_order`               | カテゴリ設定画面、無効化済みカテゴリを含む履歴表示 |
| aiExpenseDrafts | `by_group_id_and_status_and_created_at` | 指定グループのキューを状態別・作成順で取得         |
| aiExpenseDrafts | `by_group_id_and_status_and_registered_at` | 指定グループの登録済み下書きを登録日時降順で取得   |
| aiExpenseDrafts | `by_group_id_and_created_at` | 指定グループの下書き一覧を作成順で取得             |
| aiExpenseDrafts | `by_group_id_and_registered_receipt_id` | receipt登録済み下書きの参照・重複登録防止          |
| aiExpenseDrafts | `by_group_id_and_created_by_user_id` | 作成者別の下書き取得（E2E用の下書きfixture） |
| aiExpenseDraftItems | `by_group_id_and_draft_id` | 所属グループ確認済みの明細取得                     |
| aiExpenseDraftItems | `by_draft_id` | 下書きに紐づく明細取得（グループ確認は呼び出し側で実施） |
| sourceDocuments | `by_group_id_and_status_and_created_at` | 入力元の状態別一覧 |
| sourceDocuments | `by_group_id_and_date` | 期間指定の入力元取得 |
| expenseEntries | `by_group_id_and_date` | 期間指定の支出項目取得 |
| expenseEntries | `by_group_id_and_category_id_and_date` | カテゴリ別期間集計 |
| expenseEntries | `by_group_id_and_source_document_id` | 入力元に紐づく支出項目 |
| expenseEntries | `by_group_id_and_ai_expense_draft_id` | AI下書きに紐づく支出項目 |
| expenseEntries | `by_group_id_and_created_by_user_id` | 作成者別の支出項目取得（E2Eテストデータの掃除） |
| entryFavorites | `by_user_id_and_group_id` | ログイン中ユーザーのお気に入り一覧 |
| entryFavorites | `by_group_id` | グループ単位の取得（グループ削除の purge） |
| savedExpenseSearches | `by_user_id_and_group_id_and_kind` | 保存検索・最近の検索の一覧 |
| savedExpenseSearches | `by_group_id` | グループ単位の取得（グループ削除の purge） |
| recurringEntryRules | `by_group_id` | グループの定期定義一覧 |
| receiptAnalysisBatches | `by_group_id_and_status` | バッチ状態別取得 |
| receiptAnalysisBatches | `by_group_id_and_created_at` | バッチ一覧 |
| receiptAnalysisBatches | `by_group_id_and_created_by_user_id` | 作成者別のバッチ取得 |
| receiptAnalysisImageJobs | `by_batch_id` | バッチ内ジョブ取得 |
| receiptAnalysisImageJobs | `by_group_id_and_status` | グループ・状態別ジョブ取得 |
| receiptAnalysisImageJobs | `by_group_id_and_created_at` | ジョブ一覧（作成日時の新しい順） |
| receiptAnalysisImageJobs | `by_draft_id` | 下書きに紐づく解析ジョブ |
| receiptAnalysisImageJobs | `by_status_and_updated_at` | 指定状態で一定時刻より前に更新されたジョブの取得 |
| managementAuditLogs | `by_group_id_and_created_at` | グループ管理操作ログ |
| managementAuditLogs | `by_group_id_and_target_id_and_action` | 対象・操作別のログ取得（招待の掃除等） |
| managementAuditLogs | `by_action_and_created_at` | 操作種別・期間での取得。2026-12-17 時点でテスト以外の呼び出しは無い |

## 10. Convex function設計

Convex API は `api.<module>.<queries|mutations|actions>.<functionName>` 形式で参照する。
この節に挙げる関数は設計上重要な代表例であり、網羅一覧ではない。公開・internal 関数の正本は `convex/**` のコードであり、主要な振る舞いは対応するテストで検証する。関数の追加・整理ごとにここへ手動で全件を同期しない。

### 10.1 手入力（expenseEntries）

現行の入力 UI（`ExpenseEntryForm`）は `expenseEntries` を正本とする。

1枚の入力元を複数カテゴリへ分ける場合も、1件に複数カテゴリIDを保持せず、カテゴリ別の
`expenseEntries` を作成する。AI下書きの値引きは `aiExpenseDraftItems` で負数として保持し、
登録時に同一カテゴリ内で合算する。カテゴリ別正味額が0円以下になる場合は登録しない。

- `expenseEntries.mutations.createExpenseEntries(input)`
- `expenseEntries.mutations.updateExpenseEntry(id, input)`
- `expenseEntries.mutations.deleteExpenseEntry(id)`
- `expenseEntries.mutations.bulkUpdateSpendingCategories({ expenseEntryIds, receiptIds, categoryId })`
- `expenseEntries.mutations.bulkDeleteSpendingRecords({ expenseEntryIds, receiptIds })`
- 上記2つの成功時は同一mutationで `managementAuditLogs` に
  `spending_bulk_category_changed` / `spending_bulk_deleted` を1件記録する。
  `afterValue` には件数・対象ID・日付・カテゴリID/名前だけを入れ、金額・店名・メモは保存しない。
  閲覧は既存の `groups.auditLogs.listManagementAuditLogs`（ownerのみ）を使う。

### 10.2 receipts（互換層）

- `receipts.crud.updateReceipt(id, input)`
- `receipts.crud.deleteReceipt(id)`
- `receipts.summaries.getWeekSummary(weekStartDate)`
- `receipts.summaries.getWeekSummaryWithCategories(weekStartDate)`
- `receipts.summaries.getFourWeeksSummary(weekStartDate)`
- `receipts.summaries.getMonthSummaryWithCategories(month)`
- `receipts.summaries.getYearSummary(year)`
- `receipts.crud.deleteReceiptsByUser(groupId, userId)`（internal。指定ユーザーの作成データだけを対象）

`receipts` は支出と収入の両方を扱う schema 互換として残る。新規手入力は `expenseEntries` を正本とし、
収入は `entryType: "income"`、カテゴリなし、入力内容を `title` に保存する。

集計は `lib/convex/receipts/spendingEntries.ts` が `expenseEntries` と `receipts` を統合する。

### 10.3 weekSessions

- `weekSessions.mutations.getOrCreateCurrentWeekSession()`
- `weekSessions.mutations.getOrCreateWeekSession(weekStartDate)`
- `weekSessions.internal.resetWeekSessionForUser(groupId)`（internal）

### 10.4 categories

- `categories.mutations.seedDefaultCategories()`
- `categories.queries.listActive()`
- `categories.queries.listForSettings()`
- `categories.mutations.createCategory(input)`
- `categories.mutations.updateCategory(id, input)`
- `categories.mutations.deactivateCategory(id)`
- `categories.internal.deleteE2eCategoriesByUser(groupId)`（internal）

`seedDefaultCategories()` のhandlerは認証・グループ所属の確認、依存構築、エラー変換を担う。
バージョンの判定・seed・保存は `lib/usecase/categories/operations.ts` の
`seedDefaultCategories()` にまとめ、`lib/domain/categories/store.ts` の `CategorySeedStore`
ポート経由で永続化する。Convex実装は `lib/convex/categories/convexCategoryStore.ts` の
`createCategorySeedStore()` に置く。

`groups.defaultCategoriesSeedVersion` が `lib/domain/categories/defaults.ts` の
`DEFAULT_CATEGORIES_SEED_VERSION` と一致すればカテゴリの読み取りとグループ更新を省略する。
未設定・不一致の場合は従来どおり不足カテゴリの作成と既存カテゴリの補完を行い、
同じmutation内で成功後にバージョンだけを保存する。無効化状態とユーザーの設定は維持する。

`DEFAULT_CATEGORIES` を変更するときは、同じファイルの `DEFAULT_CATEGORIES_SEED_VERSION` を
増やす。これにより既存グループにも次回のseed呼び出しで定義変更の補完が適用される。
`lib/domain/categories/defaults.test.ts` の版別定義との一致検証が上げ忘れを検出するため、既存版を変更せず対応表に新しい版の定義を追加する。
保存フィールドはoptionalで、既存データの一括移行は不要。
アプリの変更を戻す場合もこのoptionalフィールドを残せば、従来のseed処理を継続できる。

### 10.5 users

- `users.mutations.upsertUser()`
- `users.queries.getUserProfile()`
- `users.queries.getReceiptImageConsent()`
- `users.mutations.acceptReceiptImageExternalApiConsent()`
- `users.mutations.updateWeeklyDays(weeklyStartDay, weeklyEndDay)`
- `users.mutations.updateMonthlyIncome(monthlyIncome?)`
- `users.internal.clearUserMonthlyIncome(userId)`（internal）

週の開始・終了曜日は `users` に保存する。`weeklyEndDay` は `weeklyStartDay` から
`getWeekEndDay()` で自動算出し、7日間の週が維持されるよう整合性を保つ。
週計算・週セッション作成・週次サマリーの集計範囲には `weeklyStartDay` が反映される。

### 10.6 export

- `dataExport.listExportEntries({ startDate, endDate, entryType?, expectedGroupId? })`

`listExportEntries` は、認証ユーザーがactive groupに所属していることを確認し、そのグループの期間内明細を返すquery。
`startDate`・`endDate` は `YYYY-MM-DD` で、形式不正または開始日が終了日より後ならエラーにする。
`entryType` に `"expense"` または `"income"` を指定した場合はその種別だけを返し、省略時は両方を返す。

返り値は `rows`・`truncated`・`groupId`。`rows` の各項目は `date`・`kind`・`title`・
`categoryName`・`amountYen`・`memo` で、日付昇順に並べる。`truncated` は1回の取得上限を
超えたことを示す。`expectedGroupId` を指定した場合、現在のactive groupと一致しなければエラーにする。

### 10.7 receipt image consent

- `users.queries.getReceiptImageConsent()`
- `users.mutations.acceptReceiptImageExternalApiConsent()`

レシート画像入力PoCでは、画像を外部APIへ送信する前にユーザー単位の同意状態を確認する。同意状態は `users.receiptImageExternalApiConsentAcceptedAt` に承認時刻として保存する。

この同意は画像送信の可否判定だけに使い、receipt 保存の認可やユーザー識別には使わない。認可は従来どおり `ctx.auth.getUserIdentity()` から得た `tokenIdentifier` を基準にする。

### 10.8 AI expense drafts

- `aiExpenseDrafts.queries.listByStatus(status)`
- `aiExpenseDrafts.queries.listByStatusPaginated(status, paginationOpts)`
- `aiExpenseDrafts.queries.getWithItems(draftId)`
- `aiExpenseDrafts.mutations.updateForReview(draftId, input)`
- `aiExpenseDrafts.mutations.deleteDraft(draftId)`
- `aiExpenseDrafts.mutations.updateDraftItemTaxOverrides(draftId, itemId, taxRatePercent?, amountBasis?)`
- `aiExpenseDrafts.mutations.applyReceiptTaxSettings(draftId, taxRatePercent?, amountBasis?)`
- `aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries(draftIds)`（主導線）
- `aiExpenseDrafts.internal.createFromExtraction(input)`（internal）
- `aiExpenseDrafts.internal.createFailedDraftFromImageAnalysis(input)`（internal）

税率別の対象額・税配分・登録額は `reinterpretDraftTax` で現在の商品と独立した印字証拠から導出する。プレビュー・保存・再表示・登録ガードは同じ境界を使い、計算済みの `taxSummaries` を次の計算の証拠にはしない。

原文は `rawObservation`、元の抽出値は `receiptInterpretation` に保持する。元のsnapshotがない旧下書きは、初回の再計算時に `source: legacy_projection` として保存する。旧フォームの明示訂正は `receiptUserOverride.taxSummaryCorrections` に履歴として保持し、対象額等を再入力にしない。税額の明示訂正だけを原文税額と区別して照合する。汎用の税内訳フォームと専用公開更新mutationは廃止する。

旧税サマリの対象額・税額・税込補助額は、元のsnapshotを含めて再計算に使用しない。税額の明示訂正はフィールド単位の編集記録を必要とし、metadataのない旧形式は税内訳単独の編集で、同率の元snapshotが一意かつ税額変更を証明できる場合だけ訂正として扱う。対象額のみの訂正、元値と同値の履歴、元snapshot欠落・重複、商品から生成した値を税額訂正へ昇格しない。

外税の推定は、現在の商品・許容端数処理・支払合計が一意に定める税率別組み合わせだけを確定する。複数の組み合わせが成立する場合、原文が矛盾・不読の場合、商品に未確認の税率・価格区分が残る場合は登録を保留する。保存だけで未確認の商品を確認済みへ昇格しない。税モデルの存在判定はプレビュー・保存・登録で共有し、税モデルのない手入力商品の単独配分flagは税モデルとして扱わない。

商品税率・表示価格のユーザー確認保持・解除と、商品別確認・全体税率の競合ルールは `skills/receipt-tax-domain` の「税率判定ルール」を正本とする。ここでは、確認状態が保存・商品置換・snapshot・再表示を跨ぐことと、未保存の商品名に対する税率選択は、今回の選択だけを `confirmedTaxRatePercent` としてレビュー保存へ渡すことだけを設計上の利用前提として扱う。

商品も税情報もないOCR払込票は既存の合計明細登録を維持する。商品なしでも独立した印字税証拠・税snapshot・訂正履歴がある場合は税ガードを省略しない。点数・数量の明示行は支払合計と税証拠から除外し、本物の合計の矛盾・不読は保持する。



### 10.9 receipt analysis jobs

- `receiptAnalysisJobs.mutations.createBatch(input)`
- `receiptAnalysisJobs.queries.listJobsByBatch(batchId)`
- `receiptAnalysisJobs.queries.listActiveJobs()`
- `receiptAnalysisJobs.queries.listJobsByDraftIds(draftIds)`
- `receiptAnalysisJobs.actions.analyzeImageJob(jobId, imageDataUrl)`
- `receiptAnalysisJobs.mutations.retryImageJob(jobId)`
- `receiptAnalysisJobs.mutations.cancelImageJob(jobId)`
- `receiptAnalysisJobs.internal.finalizeAnalysisAttempt(args)`（internal）
- `receiptAnalysisJobs.internal.recomputeBatchProgress(batchId)`（internal）
- `receiptAnalysisJobs.internal.getBatchById(batchId)`（internal）
- `receiptAnalysisJobs.actions.checkAiReviewRequired(batchId)`（internal action）

バッチ画像解析は `receiptAnalysisBatches` / `receiptAnalysisImageJobs` テーブルで管理する。
各ジョブは `analyzeImageJob` action で非同期に処理する。完了時に `finalizeAnalysisAttempt` でジョブを終端に確定し、適用されたときは `recomputeBatchProgress` でジョブの実状態からバッチの進捗を再計算する。

`analyzeImageJob` は job が `queued` のときだけ画像解析を実行し、それ以外の状態では解析せずに終了する。
有料の解析呼び出しを不正な状態で開始しないよう、`updateJobStatus` も `running` への遷移時に
job の現状態を検査する。`retryImageJob` が `failed` / `needs_review` を `queued` へ戻してから
`analyzeImageJob` を呼ぶため、再試行も同じ経路で実行される。

`createBatch` は1回につき10枚まで受け付ける。上限は `lib/domain/receiptAnalysisJobs/rules.ts` の
`MAX_RECEIPT_ANALYSIS_BATCH_FILES` で定義し、超過時は batch・job を作成せず拒否する。
ファイル名は保存前に UTF-8 で検証し、`MAX_RECEIPT_ANALYSIS_FILE_NAME_BYTES`（255バイト）まで受け付ける。
グループ内の `queued`・`running` の合計に、今回追加する画像を含めて
`MAX_RECEIPT_ANALYSIS_ACTIVE_JOBS`（100枚）を超える場合は受付を拒否する。
再試行で `queued` に戻す場合にも同じ枠を使う。枠の確認とジョブの書き込みは同じ mutation の中で行う。

Web 画像解析の開始確定時には、グループごとに日本時間の暦日で開始回数を数える。LINE画像経路の解析開始も同じ枠を消費する。モックの解析も対象に含む。上限は `lib/domain/receiptAnalysisJobs/dailyUsage.ts` の `RECEIPT_ANALYSIS_DAILY_LIMIT`（100回）で、開始を確定した再試行も1回として数える。上限に達すると画像解析を行わず、ジョブを失敗に確定する。初回は案内付きの失敗下書きを作り、再試行元の下書きがある場合はその下書きを維持する。上限は日本時間の毎日午前0時にリセットされる。

`running` または `queued` のまま `updatedAt` が `RECEIPT_ANALYSIS_STALE_JOB_MS`（45分）を
超えた job は、起動元の action が実行上限（Convex runtime の action は30分）で既に
止まっているか、action の呼び出し自体が届いていないとみなし、cron の
`recoverStaleReceiptAnalysisJobs`（5分間隔）が `failed` に確定する。
`queued` の待機は通常数秒で `startAttempt` が `running` へ進めるため、45分経っても
`queued` の job は呼び出し不達または action 開始前の停止として安全に確定できる。
1回の実行あたり最大 `RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE`（100件）まで処理し、
`failed` への遷移には `updateReceiptAnalysisJobStatus` を使う。終端通知を予約し、回復対象のバッチの進捗を再計算する。

回復時は通常の解析失敗と同じ最終状態にそろえる。初回解析で止まった job（draftId なし）
には失敗 draft を作成して job に紐づけ、再解析で止まった job（draftId あり）は既存
draft をそのまま維持する。これにより回復した job はキュー一覧に「失敗」の項目として
残り、既存の再試行導線（draft 項目から `useRetry` 経由）で処理できる。画像 dataUrl は
クライアントのセッション状態にしかないため、セッションに残っていなければ再試行時に
利用者が画像を選び直す。

回復後に遅れて届いた解析結果は `finalizeAnalysisAttempt` が `running` 以外の job への
書き込みを受理しないため破棄され、job は `failed` のまま利用者が再試行できる。

既知の制限: action が draft 作成後・`finalizeAnalysisAttempt` 前に止まると、job に
紐づかない結果 draft が残り得る（draft 側に起動元の jobId を持たないため検出できない）。
再解析 job で起きると、回復→再試行の後に同じレシートの下書きが2件並び得る。
根本対応は draft に起動元 jobId を持たせる schema 変更で、この変更の範囲外。

`createBatch` 時に `receiptAnalysisBatches.createdByUserId` に実行ユーザーの `tokenIdentifier` を保存する。
ジョブが `needs_review` など terminal 状態に更新されると、対象バッチに `aiReviewNotificationScheduledAt` を記録し、
60 分後に `checkAiReviewRequired` をスケジュールする。60 分後に、バッチのジョブが指す下書きのうち同じグループに実在して `needs_review` のものが残っていれば、
`createdByUserId` に紐づくメールアドレスへ `ai_review_required` テンプレートの通知を送信する。
件数はジョブの状態ではなく下書きの状態から、通知を積む mutation（`notifications.internal.enqueueAiReviewNotifications`）の
中で数える。0 件ならメールも LINE も積まない。
`aiReviewNotificationScheduledAt` は重複スケジュールを防ぐ。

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

既存データへの migration / backfill は不要とする。新しい下書きテーブルの追加のみで、
既存 `receipts`、`categories`、`weekSessions` の必須項目は変更しないため、既存データの読み取りは
維持される。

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

**週別支出推移（対象週を含む直近3週間）:**

- 既存の `getFourWeeksSummary` queryで対象週を含む4週間の支出合計とカテゴリ別内訳を取得する
- 新しい3週間を `@mui/x-charts` の積み上げ `BarChart` で表示する
- 最古の1週間は、表示週の前週差と直前2週間平均との差を計算するためだけに使う
- 対象週自身は平均へ含めず、直前2週間の算術平均と比較する
- Tooltipには週範囲、支出合計、カテゴリ内訳を表示する
- 表示カテゴリは金額上位5件 + 残りを「その他」に集約する
- schema、認可、保存処理は変更しない
- 空状態: 「週別の支出データがあると表示されます」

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

## 14. レシート画像入力PoC設計

本節は初回PoCの設計履歴として残す。現行の解析ジョブ・下書き保存・登録フローは10.8・10.9節を参照する。以下のフォーム候補反映・`receipts` への保存手順を現行フローとして使わない。

初回PoCでは、ブラウザで選択したレシート画像をクライアント側でリサイズし、Convex Action から OpenAI Vision 対応 API へ送信して `shopName` / `date` / `amountYen` の候補を返す。

### 14.1 プライバシーと保存方針

- 画像を外部APIへ送信する前に、初回同意ダイアログでユーザー確認を行う。
- 同意が保存されていない場合は、Convex Action を呼ばず、画像データも送信しない。
- 画像は Convex Storage や `receipts` テーブルへ保存しない。
- 抽出結果はフォーム候補であり、自動保存しない。
- 現行の登録経路は確認済み下書きを支出エントリとして保存する。

### 14.2 失敗時と拒否時

- 同意拒否時は画像送信を行わず、同じレシート入力フォームで手入力に戻す。
- 抽出失敗時はエラーと手入力可能な案内を表示し、入力済みフォーム値を壊さない。
- 開発、Preview、CI では `RECEIPT_IMAGE_EXTRACTOR_MODE=mock` を使い、通常検証で実 OpenAI API を呼ばない。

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

### 17.1 Unit test

- 週開始日、週終了日の計算
- 入力検証の純粋関数（`lib/domain/**`）と、メールテンプレートの Valibot schema
- 金額バリデーション
- カテゴリ別集計
- 前週比計算
- CSV生成とCSVインジェクション対策
- 書き出し期間の月分割

### 17.2 Component test

- レシート入力フォーム
- カテゴリ選択
- 週次サマリー表示

### 17.3 Convex function test

- 未認証時にquery/mutationが拒否される
- 他グループのデータが取得・更新できない
- 初期カテゴリseed
- 週次セッション作成と再開
- レシート作成、更新、削除
- レシート画像外部API送信の同意状態取得と承認保存
- AI支出下書きの状態・確認理由・`receipts.shopName` 変換方針
- AI支出下書きと明細のグループ境界確認、登録済み下書きの重複登録防止
- データ書き出しの種別絞り込み・新旧source併合・グループ切替検知

### 17.4 E2E test

主要フロー:

1. ClerkでGoogleログインする
2. 今週の入力を開始する
3. 支出と収入を複数件入力する
4. ダッシュボードで集計を確認する
5. 設定画面でカテゴリと週の曜日設定を確認する
6. 必要に応じてレシート画像補助やAI支出下書きキューを確認する

スマートフォン幅でも同じ主要フローが完了できることを確認する。

## 18. 実装タスク分解

1. Vite + React + TypeScriptの初期構築（完了）
2. Clerk CLI、Convex CLI、Vercel CLI/MCP、Convex MCP、Chrome DevTools MCPの初期接続（完了）
3. Vercel projectとGitHub repositoryの連携（完了）
4. Convex AI filesの追加（完了）
5. MUI theme、Tailwind CSS、基本レイアウトの整備（完了）
6. Clerk導入とGoogle OAuth設定（完了）
7. Convex導入（完了）
8. Clerk + Convex連携（完了）
9. DEV/PROD環境変数とClerk issuer設定（完了）
10. Convex schemaとindex定義（完了）
11. 認証ユーザー取得とuser初期化（完了）
12. 初期カテゴリseed（完了）
13. 週開始日、週終了日のdate utility（完了）
14. 支出入力（`expenseEntries`）、編集、削除（完了）
15. 週次セッション作成、再開（完了）
16. ダッシュボード集計（完了）
17. 週次振り返りメモ（既存データ互換のみ、UIなし）（完了）
18. カテゴリ管理（完了）
19. グループ管理・招待（完了）
20. AI支出下書きキュー（完了）
21. `sourceDocuments` / `expenseEntries` schema（M18 #177）（完了）
22. Unit testとComponent test（継続）
23. Convex function test（継続）
24. E2E test（継続）
25. レスポンシブ確認（継続）

現行コードでの実装状況は `docs/current-implementation.md` 10節を参照する。

収入入力 UI は `ExpenseEntryForm` の `entryType` 切り替えで実装済み。

旧タスクリスト上の `Unit testとComponent test` 以降は、変更内容に応じて継続的に追加・更新する。

## 19. リスクとトレードオフ

| リスク             | 内容                                | 対策                                                            |
| ------------------ | ----------------------------------- | --------------------------------------------------------------- |
| ベンダー依存       | ConvexのDB/Functionsに依存する      | データモデルを単純に保ち、CSV/JSONエクスポートを用意する        |
| SQL分析がしづらい  | Postgresほど自由なSQL分析ができない | MVPでは不要。必要になれば外部分析基盤へのexportを検討する       |
| オフライン入力なし | 通信不安定時に入力できない          | MVPではエラー表示と再試行を優先し、将来オフライン対応を検討する |
| 認可漏れ           | 他グループのデータが見えると致命的  | 全query/mutationで `groupMembers` と `groupId` を必ず確認し、テストする |
| Hono追加時の複雑化 | API層が増えて責務が曖昧になる       | Convexで足りない要件が出るまで追加しない                        |
| 環境混在           | DEVのClerkやConvexがPRODに混ざる    | Clerk application、Convex deployment、環境変数を明確に分離する  |

## 20. 実装前に決めたこと

- MUIは標準Material Design感を抑えた独自テーマにする
- Tailwind CSSはレイアウト用途に限定して採用する
- CSVエクスポートは10.6節・13節を参照する
- オフライン入力はMVPでは扱わない
- 初期デプロイ先はVercelにする
- 初期MVPでは独自ドメインを使わず、DEV/PRODともに `*.vercel.app` のURLを使う方針だった。現行の環境URLは15・16節を参照する

## 21. M18. 支出項目モデル再設計

M18では、既存MVP利用者向けに、家計簿の中心を `receipts` から `expenseEntries` に寄せ、レシートや払込票などの入力元を `sourceDocuments` として分離する。`inputSources` は説明用の言い換えとして扱う。

### 21.1 用語の役割

- `sourceDocuments`
  - schema 上の正本名とする
  - レシート、払込票、手入力、AI下書きなどの入力元を表す
  - いつ、どの経路で、何から入力したかを保持する
- `inputSources`
  - 説明文やUIで使う言い換えとして扱う
  - 意味は `sourceDocuments` と同じ
- `expenseEntries`
  - カテゴリ別支出項目を表す
  - 週次集計、カテゴリ別集計、振り返りの正本になる
  - 1つの入力元から複数件の支出項目を作れる前提を持つ

### 21.2 互換と移行

- `receipts` は互換層として残す
- 手入力・AI 登録の正本は `expenseEntries` である
- `sourceDocuments`、`expenseEntries`、`receiptAnalysisBatches`、`receiptAnalysisImageJobs` の schema は **実装済み**
- 移行期間の集計は `lib/convex/receipts/spendingEntries.ts` が担当する。対象期間（週・日・月）内に
  **1 件でも** `expenseEntries` がある場合、当該期間の `receipts` を集計から **すべて除外** して二重計上を防ぐ
- `expenseEntries` が存在しない期間は `receipts` を従来どおり集計する

### 21.3 M18の実装順

| Issue | 内容 | 状態 |
| --- | --- | --- |
| #177 | `sourceDocuments` / `expenseEntries` の schema 設計 | 完了 |
| #180 | 既存 `receipts` との互換・移行方針（`lib/convex/receipts/spendingEntries.ts`） | 完了 |
| #178 | カテゴリ別集計の `expenseEntries` 化 | 完了（`lib/convex/receipts/spendingEntries.ts`） |
| #181 | 入力元から複数のカテゴリ別支出項目を作るUI（`ExpenseEntryForm`） | 完了 |
| #173 | レシート画像認識時のカテゴリ自動判定 | 未着手 |
| #179 | AI下書きからカテゴリ別支出項目候補を作成 | 完了（`registerReadyDraftsAsExpenseEntries`） |
| #175 | 登録済みカード表示改善 | 未着手 |
| #102 | 受け入れ確認 | 継続 |

### 21.4 主要 mutation / query 方針

- `sourceDocuments` は schema 上の正本だが、**公開 CRUD API は未実装**。現行の手入力・AI 登録は `expenseEntries` と `aiExpenseDrafts` を直接使う。
- `expenseEntries` は家計簿集計の正本として CRUD する。
- 手入力では `sourceDocumentId` なしの `expenseEntries` を許容する。
- AI 登録では `aiExpenseDraftId` で下書きと支出項目を紐づける。
- 1つの `sourceDocuments` から 0 件以上の `expenseEntries` を作れる設計だが、現行フローでは未使用。
- 既存 `receipts` の query / mutation は当面の互換層として残す。
- 所有境界は `ctx.auth.getUserIdentity()`、`groupMembers`、`users.activeGroupId` から解決した `groupId` を基準に統一する。

### 21.5 schema 案

#### sourceDocuments

入力元の原本を表す。手入力・レシート・払込票・AI 下書きの共通入口にする。**schema のみ実装済み。公開 API は未実装。**

- `groupId`: `Id<"groups">`
- `sourceType`: `manual` / `receipt` / `convenience_payment` / `invoice` / `unknown`
- `status`: `draft` / `ready` / `finalized`
- `date`: `string` optional
- `totalAmount`: `number` optional
- `shopName`: `string` optional
- `paymentPlace`: `string` optional
- `payeeName`: `string` optional
- `paymentPurpose`: `string` optional
- `imageStorageId`: `Id<"_storage">` optional
- `createdAt`: `number`
- `updatedAt`: `number`

#### expenseEntries

カテゴリ別支出項目を表す。週次集計・カテゴリ集計・一覧表示の正本にする。

- `groupId`: `Id<"groups">`
- `sourceDocumentId`: `Id<"sourceDocuments">` optional
- `aiExpenseDraftId`: `Id<"aiExpenseDrafts">` optional
- `date`: `string`
- `amount`: `number`
- `categoryId`: `Id<"categories">` optional（支出では実質必須。収入は未設定）
- `title`: `string`
- `memo`: `string` optional
- `entryType`: `expense` / `income`
- `source`: `manual` / `ai_suggested` / `imported`
- `createdAt`: `number`
- `updatedAt`: `number`

#### `sourceDocumentId` の扱い

- 手入力で支出項目だけ作る場合は `sourceDocumentId` を入れない。
- 画像・払込票・AI 下書き由来の項目は、対応する `sourceDocuments` がある場合のみ `sourceDocumentId` を入れる。
- 1つの `sourceDocuments` に対して `expenseEntries` が 0 件のまま残るのは、下書き保存または一時保留として許容する。
- `sourceDocuments.status = finalized` は、少なくとも 1 件の `expenseEntries` が紐付いた状態を基本とする。

### 21.6 index 案

- `sourceDocuments`
  - `by_group_id_and_status_and_created_at`
  - `by_group_id_and_date`
- `expenseEntries`
  - `by_group_id_and_date`
  - `by_group_id_and_category_id_and_date`
  - `by_group_id_and_source_document_id`
  - `by_group_id_and_ai_expense_draft_id`
- `managementAuditLogs`
  - `by_group_id_and_created_at`

### 21.7 互換境界

- `receipts` は互換層として維持する。手入力・AI 登録は `expenseEntries` を正本とする。
- 集計の正本ロジックは `lib/convex/receipts/spendingEntries.ts` に集約する。
- M18 の後続 Issue は `expenseEntries` を正本として扱える。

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
