# 現行実装スナップショット

このドキュメントは、Suzumemo（repository: `kakeibo`）の**現行コードから確認できる実装状態**をまとめる。

要件・設計ドキュメントには将来方針や互換性維持のための記述も含まれるため、実装済みかどうかを判断するときは本書とコードを参照する。コードと本書が食い違う場合はコードを正とし、変更したPRで本書も追随させる。

更新基準: `preview` branch のコード（2026-12-17確認、`4822c20c`）

## 1. 技術スタック

`package.json` で確認できる主要構成は次のとおり。

| 領域 | 現行実装 |
| --- | --- |
| フロントエンド | Vite + React + TypeScript |
| ルーティング | React Router |
| UI | MUI / MUI X Charts / MUI X Date Pickers |
| バックエンド・DB | Convex |
| 認証 | Clerk |
| 入力バリデーション | `lib/domain/**` の純粋 TypeScript 検証関数 + Convex validators（Valibot はメールテンプレートの payload 検証だけ） |
| メール | Resend + React Email |
| テスト | Vitest + Testing Library + Playwright |
| ホスティング | Vercel |
| Node.js toolchain | mise |
| package manager | pnpm |

開発時のNode.jsバージョンは `mise.toml`、Node.jsの互換条件は `package.json` の `engines`、pnpmのバージョンは `package.json` の `packageManager` を正とする。

## 2. フロントエンド構成

`src/features/` はFeature-based構成で、現行コードには次のfeatureが存在する。

- `account-deletion`
- `ai-expense-queue`
- `app-shell`
- `auth`
- `dashboard`
- `expense-entry`
- `expense-search`
- `export`
- `first-run`
- `group-admin`
- `monthly-summary`
- `receipt-review`
- `settings`
- `summary-shared`
- `system-admin`
- `ui`
- `week`
- `weekly-summary`
- `yearly-summary`

うち `receipt-review` と `summary-shared` は barrel（`index.ts`）を持たない共有 feature で、中身のファイルを直接 import する。

特に、従来の週次中心の構成に加えて、**月次サマリー・年次サマリー・履歴検索**が実装済みである。

## 3. 現行ルーティング

`src/router.tsx` を正とする。主要ルートは次のとおり。

| パス | 画面・用途 | 備考 |
| --- | --- | --- |
| `/` | ダッシュボード | グループ認可配下 |
| `/welcome` | 最初の1件（初回体験の最後。グループ作成後に開く） | グループ認可配下 |
| `/weeks/current/input` | 支出・収入入力 | グループ認可配下 |
| `/weeks/:weekStartDate` | 週次サマリー | lazy load |
| `/months/:month` | 月次サマリー | lazy load |
| `/years/:year` | 年次サマリー | lazy load |
| `/search` | 履歴検索（支出・収入） | lazy load |
| `/settings` | 設定 | 設定画面。構成の正本は `docs/ui-ux-design.md` 5.4 節 |
| `/export` | データの書き出し | lazy load。期間・種別を指定したCSVダウンロード |
| `/settings/line/callback` | LINE Login callback | Web側連携完了導線 |
| `/settings/account/delete` | アカウント削除 | グループ認可配下 |
| `/settings/account/delete/status` | アカウント削除状況 | 認可ガード外の専用状態画面 |
| `/categories` | 設定 | `/settings` と同じ画面への互換ルート |
| `/guide` | 使い方 | グループ認可配下 |
| `/privacy` | プライバシーポリシー | 公開 |
| `/terms` | 利用規約 | 公開 |
| `/maintenance` | メンテナンス | 公開 |
| `/updates` | 更新履歴 | 公開 |
| `/group/setup` | グループ作成 | グループ未所属ユーザー向け。作成後は `/welcome` へ進む |
| `/group/select` | グループ選択 | 複数所属ユーザー向け |
| `/group/invitations/accept` | グループ招待受諾 | Clerk invitation連携 |
| `/invitations/accept` | システム招待受諾 | システム管理者からの招待の受け入れ。`GroupRouteGuard` の外 |
| `/group/delete/status/:jobId` | グループ削除状況 | 非同期削除ジョブ |
| `/admin` | システム管理 | `SystemAdminRouteGuard` 配下 |

`/admin` 配下には、ユーザー検索・詳細、グループ検索・詳細、監査ログ、システム管理者管理、システム招待、グループ削除復旧、通知設定の画面がある。

`/sso-callback` は通常のルートではなく `src/App.tsx` で直接処理する。公開パス・認証遷移とグループルートガードの境界は `docs/auth-guard.md` を参照する。

### 3.1 グループルートガード

通常の家計機能は `GroupRouteGuard` 配下に置かれている。

- Clerk/Convex認証の確定を待つ。
- アカウント削除処理中の場合は `/settings/account/delete/status` へ送る。
- グループ未所属の場合は `/group/setup` へ送る。
- 複数所属等で表示対象が未選択の場合は `/group/select` へ送る。
- 条件を満たした場合だけ `AppLayout` 配下の家計機能を表示する。

## 4. 履歴・振り返り機能

### 4.1 週次サマリー

`/weeks/:weekStartDate` で週単位の支出・収入とカテゴリ別集計を確認する。画面仕様の正本は `docs/ui-ux-design.md` 5.3節で、ここでは実装の構成だけを書く。

- 先頭に週間天気の帯（`WeekWeatherBand`）を置き、支出のある日を選ぶとその日に最初に表示される支出グループの親行（複数明細のレシートではグループ見出し行）へスクロール・フォーカスする
- カテゴリ別集計は共有部品（`CategoryBreakdownCard`）を枠のない面（`surface="flat"`）で表示し、カテゴリごとの件数・金額・割合を示す。支出・収入一覧は共有部品（`ReceiptListCard`・`IncomeListCard`）を同じく `surface="flat"` で表示する。波紋を止める設定とキーボードフォーカスの輪郭はアプリ全体の theme で制御し、パネル全体を `QuietInteractionThemeProvider` で包んで reduced motion と動きの時間を揃える
- 履歴ナビゲーション（`HistoryNavigation`）から月次サマリーと履歴検索へ、週ナビゲーターの下のボタンから対象年の年次サマリーへ移動できる
- 支出明細の一括カテゴリ変更・一括削除はグループ管理監査ログへ記録する

### 4.2 月次サマリー

`/months/:month` で次を実装している。画面仕様の正本は `docs/ui-ux-design.md` 5.12節。

- 月移動と当月への復帰
- 月間の支出・収入・収支
- カテゴリ別支出
- 月に重なる週の帯（曜日・日付・支出件数、PCは支出合計。月外の日は件数・合計に数えない）
- 日付選択による `?date=YYYY-MM-DD` の明細絞り込み
- 支出・収入一覧
- 支出・収入の編集と削除
- 対象年の年次サマリーへの導線

不正な月または未来月は現在月へ正規化する。

- グループ月予算（#1523）: 範囲はグループ全体の月額のみ（カテゴリ別予算・月末予測なし）。設定は `/settings` の月予算パネルからオーナーのみが変更し、閲覧はメンバー全員。変更は監査ログ `group_monthly_budget_changed` に記録する。消化率・残額は「今月」を表示しているときだけ月次サマリーに出す（過去の月には出さない）。ダッシュボードではPC・SPとも同じ部品（`DashboardMonthlySummaryLink`）で、「今月の月次サマリーを見る」リンクの直下に当月の残額（超過時は超過額）を表示する（幅で変わるのは文字の寄せだけ）。

### 4.3 年次サマリー

`/years/:year` で次を実装している。

- 年移動と今年への復帰
- 年間の支出・収入・収支
- 月ごとの収支推移
- 収支の折れ線グラフ
- カテゴリ別の積み上げ面グラフ
- 年間のカテゴリ別支出
- 12か月の一覧から月次サマリーへ移動する導線

不正な年または未来年は現在年へ正規化する。

### 4.4 履歴検索

`/search` で支出・収入を横断して検索できる。現行フィルタは次のとおり。

- すべて・支出・収入の種別
- 店名・商品名・銀行名・メモ
- カテゴリ
- 金額の下限
- 金額の上限
- 期間プリセット（今週・今月・先月・直近3か月・今年）と任意の日付範囲（最大1,200か月）

検索条件はURL queryとして保持する。結果は日付・IDのキーセットカーソルで100グループずつ追加取得できる。検索条件に連動して該当件数、支出・収入・収支、期間推移、カテゴリ別支出、前期間比較を表示する。
検索条件はアカウント側（Convex `savedExpenseSearches`、利用者×所属グループ単位）へ保存できる。「この条件を保存」で名前（前後空白除去後1〜30文字）を付けると保存した検索（最大20件）に残り、「検索」操作（「絞り込む」）で条件1つ以上を適用すると最近の検索（最大5件、同じ条件は先頭へ移動）に自動記録される。どちらも一覧のタップで `/search?<query>` へ遷移して再適用し、表示名は保存名または条件の要約で、グループ削除・退会時のpurge対象である。保存条件の削除は所有者のみで、名前変更・並べ替え・最近の検索の手動削除は無い。
期間推移は日次・週次・月次を期間に応じて選び、バケット生成前に上限を検証する。日付範囲を省略した場合も、履歴から補完した範囲に同じ上限を適用する。
移行期間に旧`receipts`が残る場合は、同じ月の新旧データも結合し、取得元を含むIDで重複を除く。週次・月次サマリーとは異なり、履歴検索では利用可能な両形式の履歴を表示する。

読み込み件数が上限（10,000件）を超える場合は並び順の先頭側だけを取り込む。「日付が新しい順」「金額が大きい順」は新しい側から、「日付が古い順」は古い側から取り込むため、金額順が打ち切られた場合は取り込んだ範囲内での金額順になり（新しい10,000件の中での金額順）、その旨を画面上で案内する。期間を絞ると全件を対象に並べられる。

なお、一覧は並び順の先頭側から取り込むが、集計（合計・件数・推移・前期間比較）は並び順に依存せず、常に日付が新しい側の範囲で行う。集計は並び順に関係なく、日付が新しい側の10,000件で行う。「日付が古い順」のときだけ一覧（古い10,000件）と集計（新しい10,000件）が別の範囲を指すため、その旨を画面上で案内し、集計用に新しい側を読み直す。期間を絞れば一覧・集計ともに全件を対象にできる。

### 4.5 履歴ナビゲーション

`HistoryNavigation` は次の3画面を共通の「履歴」導線として扱う。

1. 週次サマリー
2. 月次サマリー
3. 履歴検索

年次サマリーは月次サマリー等から遷移する上位の振り返り画面として実装されている。

### 4.6 データの書き出し

- `/export` で期間・種別（支出/収入/両方）を指定し、利用中グループの全明細を BOM 付き UTF-8 の CSV で出力する（`listExportEntries`）。値は CSV インジェクション対策として先頭が `= + - @ \t \r \n` の場合 `'` を前置し、`" , 改行` を含む値はクォートする。
- 明細単位: `expenseEntries` は明細ごとに1行、旧形式 `receipts` はレシート1件ごとに1行。レシート合計の調整額は別行にしない。未分類（カテゴリ未設定）の明細はカテゴリ欄が空になる。
- 新旧データ: `expenseEntries` と `receipts` の両方を結合して出力する。重複除去は source-qualified ID（recordType + ドキュメントID）単位のみで、移行期間に同じ実績が両 source に存在する場合は両方が出力される（履歴検索と同じルール）。
- 取得上限: 1か月・1つの source あたり最大10,000件。期間は月ごとに分割して取得し、超過した月はエラーとして期間を短くするよう案内する。
- グループ切替の検出: 月ごとの分割取得で1回目の結果の `groupId` を2回目以降の `expectedGroupId` 引数に渡し、書き出し中に利用グループが切り替わるとエラーで中止する（別グループの行が同じCSVに混ざらない）。
- 照合とのずれ: 週次・月次サマリーは新旧 source を互換ルールで月単位に切り替えるが、書き出しは両 source を併合する。移行期間中の月はサマリーの合計と件数・金額がずれうる。初期期間は日本時間の当月の月初から月末まで。

## 5. 家計データの正本

`convex/schema.ts` と現行の保存・集計コードを基準に、家計データは次のように整理する。

### 5.1 `expenseEntries`

**手入力・AI登録・集計の主導線における正本。**

主なフィールド:

- `groupId`
- `createdByUserId`（optional）
- `sourceDocumentId`（optional）
- `aiExpenseDraftId`（optional）
- `date`
- `amount`
- `categoryId`（支出で使用。収入では未設定）
- `title`
- `memo`（optional）
- `entryType`: `expense` / `income`
- `source`: `manual` / `ai_suggested` / `imported`

### 5.2 `sourceDocuments`

入力元を表すschema上の正本。

- `sourceType`: `manual` / `receipt` / `convenience_payment` / `invoice` / `unknown`
- `status`: `draft` / `ready` / `finalized`

現行コードではschemaは存在するが、一般利用向けの公開CRUDを中心導線にはしていない。

### 5.3 `receipts`

既存データとの互換層として残っている。新規の手入力・AI登録は `expenseEntries` を主導線とする。

集計コードは移行期間の二重計上を避けるため、期間・種別ごとに `expenseEntries` と互換 `receipts` の取得元を選ぶ。週収入・月収入・履歴検索の違いは `docs/technical-design.md` 12.2節を参照する。

### 5.4 `recurringEntryRules`

家賃・光熱費など毎週・毎月くり返す支出・収入の定期定義。グループ単位で共有され、設定画面で登録・編集・停止（`active=false`）できる。

主なフィールド: `kind`（expense/income）、`title`、`amountYen`、`categoryId`（支出必須）、`shopName`、`memo`、`frequency`（weekly/monthly）、`dayOfWeek`/`dayOfMonth`、`active`、`registeredForDates`（登録済みの発生日の履歴。最新90件まで保持）。

入力画面には期日が到来した定義が一覧され、「登録」1タップで直近の発生日（JST基準・当日含む）の支出・収入として記録される。登録できるのは直近の1回分だけで、それより前の発生日は自動では登録しない（しばらくアプリを開かなかった場合に飛ばされた分は手動で記録する）。二重登録は `registeredForDates` の期間キー（monthlyは `YYYY-MM`、weeklyは発生日を含む週の開始日）で判定するため、繰り返し条件を変更しても同じ期間には1回しか登録できない。期日を使わないテンプレ呼び出しはお気に入り（#1522）が担当し、期日にサーバー側で自動生成する方式は現行に無い。

### 5.5 `entryFavorites`

入力画面で支出の単一明細を再利用するためのお気に入り。利用者ごと・所属グループごとの個人データで、グループ内の他メンバーには共有されない。

主なフィールド: `userId`、`groupId`、`title`、`categoryId`、`amountYen`、`memo`（optional）、`createdAt`、`updatedAt`。

保存・一覧・削除は認証済みユーザーのactive groupをサーバー側で解決する。一覧は `userId` + `groupId` で絞り、保存時はカテゴリが同じグループの有効なものか検証し、削除時も本人・現在グループのレコードだけを対象にする。一覧は作成日時の新しい順で返し、件数上限やページネーションは現行では持たない。

週次・月次サマリーと履歴検索の支出明細行にある「複写」は、その明細の表示名（明細名または店名）・金額・カテゴリ・メモを入力フォームへ1回だけ初期値として渡す。表示名は「店舗名 / 支払先」へ入り、複写時点では保存せず、入力画面で内容を確認して保存する。収入行には複写を出さない。

グループ削除では `entryFavorites` がpurgeステージに含まれ、`by_group_id` で物理削除される。退会処理でもuserId紐付きデータとしてpurge対象に含まれる。

## 6. AIレシート入力

現行コードでは次の構成を持つ。

- `aiExpenseDrafts`
- `aiExpenseDraftItems`
- `receiptAnalysisBatches`
- `receiptAnalysisImageJobs`
- `receiptImageExtraction`

AI解析結果は直接確定登録せず、下書き・明細・解析ジョブとして管理し、ユーザー確認後に `expenseEntries` へ登録する。

画像本体は長期保存を前提とせず、同一ブラウザセッション内のプレビューを基本とする。OpenAIへの実送信は環境変数で制御し、通常のLocal / Preview / CIではmockを使う方針である。

画像解析の開始には、グループごとに日本時間の暦日で100回の上限があり、Webのバッチ解析とLINE画像解析が同じ利用枠を共有する。モック解析も回数に含め、開始を確定した再試行も1回として数える。上限に達すると有料の画像解析を行わず、Webはジョブを失敗に確定し、LINEはジョブを `daily_limit` でスキップして上限到達の案内を返信する。LINE画像の自動再試行では、初回に利用枠を消費したグループへ解析対象を固定し、active groupが変わっても別グループの枠・カテゴリ・保存先を使わない。上限は日本時間の毎日午前0時にリセットされる。

## 7. 認証・グループ・システム管理

### 7.1 認証と所有境界

- 認証はClerkを使用する。
- Convex側では `ctx.auth.getUserIdentity()` から認証ユーザーを確認する。
- 家計データの所有境界は `groupId` と `groupMembers` を基準にする。
- `users.activeGroupId` が現在操作中のグループを表す。

### 7.2 グループと退会

ユーザーは複数グループに所属でき、ロールは `owner` / `member` を持つ。招待はClerk invitationとアプリ側 `groupInvitations` / `groupMembers` を組み合わせて管理する。
招待リンクを開いた段階では所属や利用中のグループを変更しない。認証後に招待先を確認し、本人が参加ボタンを押して受諾する。別の利用中グループから切り替える場合は個別の同意を必須とし、確認後に利用中グループが変わっていれば再確認する。グループ招待には作成から7日間の有効期限があり、期限切れの `pending` 招待は遅延的に `expired` へ確定して拒否する（期限境界や遅延確定の詳細は `docs/group-admin-permissions.md`「メール招待の有効状態」を正本とする）。

グループ削除は同期的な全件削除ではなく、`groupDeletionJobs` を使ったboundedな非同期ジョブとして実装されている。

セルフサービス退会も非同期処理である。開始時は誤操作防止の確認入力に加えて Clerk の本人再認証を要求する。公開 action がサーバー側で退会開始可否を検証し、その判定条件は `docs/auth-guard.md` の「退会開始の本人再認証」を正本とする。再認証が必要な場合は `useReverification` 用の応答を返し、無効な token では退会リクエストを作成しない。退会開始の mutation は internal であり、実際のグループ脱退・削除、Clerk identity 削除、最終化は既存の非同期ジョブが行う。

### 7.3 システム管理者

システム管理者は `systemAdmins` を正本とし、グループ内の `owner` / `member` とは分離する。

`/admin` では管理情報を扱うが、システム管理者であること自体を家計データ横断アクセスの根拠にはしない。

## 8. LINE連携の現行実装

LINEはClerk認証を置き換えるログイン方式ではなく、認証済みWebユーザーへ紐づく外部チャネルとして扱う。

### 8.1 Web側アカウント連携

実装済み:

- `/settings` のLINE連携パネル
- `/settings/line/callback`
- OAuth 2.1相当の認可コードフロー
- PKCE (`S256`)
- state / nonce検証
- LINE ID tokenのaudience / issuer / expiry検証
- 連携解除

関連テーブル:

- `lineLinkRequests`
- `lineAccountLinks`
- `lineLinkAuditLogs`

### 8.2 Messaging API Webhook

`POST /webhooks/line` をConvex HTTP Actionとして実装している。

- raw bodyに対する `x-line-signature` のHMAC-SHA256検証
- 最大1MBのpayload制限
- JSON変換後の許可フィールドだけを内部イベントへ変換
- `webhookEventId` による冪等処理
- 未連携ユーザーへの案内返信
- 連携済みtextメッセージからの読み取り専用サマリー返信（今週の支出・収入・カテゴリ別・週別推移。未知テキストは使い方案内のみ。代表的な自然文はルールベースで既存intentへ正規化する）
- サマリー返信と使い方へのクイックリプライ（既存テキストコマンドと `APP_BASE_URL` の `/weeks/current/input`。未連携案内には家計操作を付けない）
- 連携済みimageメッセージの一時取得とAI支出下書き作成（Webと日次100回のグループ利用枠を共有し、上限到達時は `daily_limit` でスキップ。自動再試行は初回消費グループへ固定し、Web確認必須でLINE側での登録・編集・削除はしない）
- Messaging API channel 向け default Rich Menu のセル定義（`lib/domain/lineSummary/richMenu.ts`）、設置用画像、および mock-safe な apply client（`lib/convex/lineWebhook/lineRichMenuClient.ts`）。実行時の自動適用はしない。人間が `pnpm run line:rich-menu -- --apply` で非Production channelへ設置する。セルは読み取り専用サマリーの message action のみで、レシート送信と Web 起動はクイックリプライ側に置く

関連テーブル:

- `lineWebhookEvents`
- `lineImageJobs`

LINEからの家計データ登録・更新・削除は「実装済み」とは扱わない。画像intakeの登録面は既存のWeb AI支出下書きキューである。

### 8.3 LINE環境変数

詳細は `docs/environment-variables.md` を正とする。主要変数は次のとおり。

- `LINE_INTEGRATION_MODE`
- `LINE_LOGIN_CHANNEL_ID`
- `LINE_LOGIN_CHANNEL_SECRET`
- `LINE_LOGIN_REDIRECT_URI`
- `LINE_MESSAGING_CHANNEL_SECRET`
- `LINE_MESSAGING_CHANNEL_ACCESS_TOKEN`

`mock` modeはProductionでは使用できない。

## 9. HTTPエンドポイント

`convex/http.ts` で常時登録される外部Webhook:

| Method | Path | 用途 |
| --- | --- | --- |
| POST | `/webhooks/resend` | Resend webhook |
| POST | `/webhooks/line` | LINE Messaging API webhook |

Resend webhookは署名検証済みpayload最上位の発生時刻を使い、通知の順序を判定する。旧形式でWebhook状態更新済みのメールは過去の正確な発生時刻を復元できないため、状態を保留する。対象jobが存在する間はイベント記録と配信停止を続け、通知を受けた旧jobの保持期限を延長する。保留は自動解除されず、同じイベントの再送でも解除されない。終端メールjobは最終更新から30日、イベントは処理時刻から30日でそれぞれ削除対象となる。job削除後に届いた通知はイベントとして記録するが、既存仕様では配信停止には反映されない。旧データを正確に自動復旧する機能はない。将来の個別復旧では、[Resend Webhook API](https://resend.com/changelog/headless-webhook-api) の保持期間内に対象Webhookのイベントpayloadを取得・照合する方法が候補となる。ただし履歴の網羅性や未着イベントを確認できない場合は保留を維持する。同じIDのWebhook再送では重複排除され、保留は解除されない。復旧機能は未実装であり、実データの調査・本番変更は対象と操作の明示承認が必要。

送信結果の保存より先に受信したイベントは未適用のまま記録し、providerMessageIdをjobへ保存するmutation内で、そのIDのイベントを照合する。状態・配信停止の反映と適用印（`emailWebhookEvents.appliedAt`）を同じtransactionで保存するため、Webhookと送信保存の順序に依存せず、再送・送信結果の再保存でも二重反映やsentへの巻き戻りを防ぐ。未知のメッセージはjobに結びつくまで配信停止に使わず、発生時刻のない旧イベントは推測で適用しない。保持期間とcleanup条件は変えない。既に関連づけ済みの全jobを走査・復旧するmigrationは行わない。

`appliedAt` はoptionalで既存行のbackfillは不要。修正を戻す場合も、書き込み済み行との互換性のためschemaのoptionalフィールドは残し、処理側の変更だけを戻す。フィールドの削除や既存データの個別復旧は別途承認・migrationが必要となる。

E2E専用HTTPエンドポイントはデプロイ時の環境変数に依存せず常時登録される。各handlerは `APP_ENV=development` とsecretを実行時に検証する。seed・cleanup等は固定E2Eユーザーも検証するが、`/e2e/purge-orphans` はユーザーIDを要求せずdeployment全体の孤児・終端運用データを対象にする。対象範囲とcron経路は `docs/environment-variables.md` を参照する。

## 10. 現行コードで未実装・将来扱いの主な項目

コード確認時点で、次は実装済み機能として扱わない。

- 月収入の集計への反映（設定UIは実装済みだが `monthlyIncome` は保存のみで集計には未使用。表示は必要になった時点で別Issue）
- `sourceDocuments` を中心にした一般利用向け公開CRUDフロー
- LINEからの支出・収入登録、更新、削除
- オフラインファースト/PWAの完成フロー

## 11. 開発・検証コマンド

`package.json` のscriptsを正とする。代表的な検証は次のとおり。

```bash
pnpm test --run
pnpm run lint
pnpm run format:check
pnpm run build
pnpm run e2e:smoke -- --project=chromium
pnpm run e2e -- --project=chromium
pnpm run e2e:public -- --project=chromium
pnpm run test:email-integration
```

E2Eは `scripts/sync-e2e-env.mjs` を経由して `.env.local` を同期する。worktreeを使う場合もE2Eを省略理由で通過させず、必要な環境同期を行ってから実行する。詳細は `docs/development-process.md` を参照する。

## 12. ドキュメント同期ルール

次の変更を行うPRでは、本書の更新要否を確認する。

- `src/router.tsx` のルート追加・削除・責務変更
- `src/features/` のfeature追加・削除
- `convex/schema.ts` の主要データモデル変更
- 家計データの正本変更
- 認証・グループ認可境界の変更
- `/admin` の権限・機能境界変更
- LINE / Resend / OpenAI等の外部サービス境界変更
- 現在「未実装」と記載している機能の実装

要件の背景・将来方針は `docs/requirements.md`、アーキテクチャの詳細は `docs/technical-design.md`、画面ごとの表示・操作・文言の仕様は `docs/ui-ux-design.md`、環境変数は `docs/environment-variables.md` を参照する。画面仕様は本書に複製せず、構成の要約と正本への参照にとどめる。本書はそれらを置き換えるものではなく、**コードから確認できる現在地を明示するための索引兼スナップショット**である。
