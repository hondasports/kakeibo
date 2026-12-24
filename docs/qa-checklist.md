# QA チェックリスト

このドキュメントは、kakeibo プロジェクト（UI ブランド名: Suzumemo）の品質確認手順をまとめたものです。

## 自動検証（CI）

CI チェックの詳細は `docs/development-process.md`「CI とマージ条件」を参照してください。

### ローカル確認コマンド

変更内容に応じて、次を選択して実行します。

```bash
pnpm test --run
pnpm run lint
pnpm run format:check
pnpm run build
pnpm run e2e:smoke --project=chromium
pnpm run e2e --project=chromium
```

エージェント作業（`AGENTS.md` / `skills/*/SKILL.md`）でコード変更を含むPRを納品する場合は、PR作成前または差し戻し修正後に
ローカルで必要なE2Eを実行します。Issue 用 worktree では作成直後に `preview` 用 worktree の
正本 `.env.local` をコピーし、Convex 反映または E2E の直前には
`pnpm run e2e:env-sync` を実行して `.env.local` 同期、Convex `APP_ENV`・`APP_DISPLAY_ENV`・
`E2E_CLERK_USER_ID`・`E2E_CLEANUP_SECRET` 反映、
cleanup 認証確認まで成功させます。正本が無い場合は `docs/development-process.md` の bootstrap 手順で復旧します。

通常のローカル開発・ローカルE2Eは `pnpm run dev` でlocal ConvexとViteを起動します。
`e2e:env-sync` はlocal deploymentを選択した `.env.local` をcloud正本で上書きしません。
cloud dev deploymentへ同期する必要がある場合だけ、`pnpm run convex:dev:cloud` と
`pnpm run e2e:env-sync:cloud` を明示的に実行します。

環境変数不足、Convex CLI 認証不足、Clerk/Convex/Vercel の一時的な問題で必要なローカル E2E が
実行できない場合は、まず不足や障害を解消して再実行します。解消できないときの扱いは
[`docs/development-process.md`](development-process.md#6-verification) の「Verification」に従います。

### テストケース判断

- E2E・ユニットテストの追加要否は、要件、実装コード、既存テストを読んで判断します。
- 判断のためだけに `e2e-test-case.md` のような一時ファイルは作りません。
- 追加・変更したシナリオは、該当する `e2e/*.spec.ts` やコンポーネントテスト内のテスト名・コメントを正本として記録します。
- 細かい入力バリデーションや境界値はユニットテストを優先し、E2Eは主要導線、認証・権限、データ保存、重大な回帰リスクへ絞ります。

### 主要E2E観点

変更内容に応じて、次の導線から必要な範囲を選んで確認します。

- 支出入力（`ExpenseEntryForm`）: 日付、店舗名/支払先、金額、カテゴリ、メモを `expenseEntries` に保存できること。成功 Snackbar に店舗名/支払先と金額が出て、1件保存では `元に戻す` で件数・合計が保存前に戻ること
- 複数支出項目モード: 内訳合計と合計金額の差額確認ダイアログが機能すること
- 収入入力 UI: 支出・収入切替、カテゴリなし保存、未保存値保持、支出専用操作の非表示を確認
- 週次サマリー: 直近3週間の積み上げ棒グラフ、見切れない円・万円の軸ラベル、週合計・週範囲・カテゴリ凡例、内訳付きTooltip、空状態が表示されること
- 週次サマリーの支出一覧: 初期表示が5件で、残件数付きの全件展開、編集・削除、メモの展開・折りたたみが機能すること
- 週次サマリーの一括操作（`e2e/weekly-summary-bulk-ops.spec.ts`）: 明細選択、表示中のみ全選択、カテゴリのステージ付きプレビューと「変更する」、キャンセルで非反映、一括削除の件数確認と取り消し不可、週移動で選択解除
- 一括カテゴリ変更・一括削除の成功後、ownerの設定画面管理操作ログに件数が残ること。失敗時は監査行が増えないこと。金額・店名がログに出ないこと
- 週次サマリーのレスポンシブ: PCはグラフとカテゴリ内訳が2カラム、SPは1カラムかつ横スクロールなしで、編集・削除操作が44px以上あること
- 週次サマリー境界値: 前週の支出合計が0円または前週データがない場合、前週差が「比較データなし」（増減の色なし）と表示されること
- 設定: カテゴリ設定と週の開始曜日を保存できること（終了曜日は自動）
- グループ管理（`e2e/group-access.spec.ts`）: グループ作成、招待、切り替え、メンバー削除。グループ削除はownerの名称確認、status画面、開始直後のアクセス遮断、実engine完了後の選択/setup遷移を確認する。開始・失敗・完了通知の宛先とdedupeはConvex testで確認する
- 公開ページ（`e2e/public-pages.spec.ts`）: `/privacy`、`/terms` が認証なしで表示されること
- 認証状態画面（`e2e/auth-status-pages.spec.ts`、`@public`）: 認証状態画面と全画面ローディングがSP/PCで横にはみ出さず、操作が44px以上・キーボードフォーカスとreduced motionに対応すること
- AI支出下書き（`e2e/ai-expense-queue.spec.ts`）: `ready` / `needs_review` の確認、編集、税警告表示、`registerReadyDraftsAsExpenseEntries` によるまとめて登録、セッション内サムネイル/拡大プレビュー、失敗時の固定ヒントと再撮影導線、複数画像を同一バッチとして扱う進捗表示、全件`ready`までの一括登録無効化、複数バッチの混在防止
- AI支出下書きの税（`e2e/ai-expense-queue.tax-evidence.spec.ts`・`e2e/ai-expense-queue.tax-regression.spec.ts`・`e2e/ai-expense-queue.tax-summary-state.spec.ts`・`e2e/ai-expense-queue.basis-regression.spec.ts`・`e2e/ai-expense-tax-allocation.spec.ts`）: 税率・税内訳の確認から保存・再表示・登録まで支払額と税額が一致すること、旧形式・矛盾した税内訳、税抜補正、未配分明細の配分。判定ルールの正本は `skills/receipt-tax-domain`
- 認証（`e2e/auth.spec.ts`）: 未認証時のリダイレクト、ログイン後のダッシュボード表示
- ナビゲーション（`e2e/navigation.spec.ts`）: 主要画面間の遷移
- 設定（`e2e/settings.spec.ts`）: カテゴリ・週設定の保存
- レスポンシブ（`e2e/responsive.spec.ts`）: SP/PC 幅でのレイアウト崩れがないこと
- ダッシュボード（`e2e/dashboard.spec.ts`・`e2e/receipt-form.spec.ts`・`e2e/navigation.spec.ts`）: 週間天気の帯と幅ごとの導線・表示、保存後のホーム集計と主要画面への導線
- 月次サマリー（`e2e/monthly-summary.spec.ts`）: 週の帯からその日の明細へ移り、月全体へ戻れること
- 年次サマリー（`e2e/yearly-summary.spec.ts`）: 12か月の横棒一覧からキーボードで月次へ移れること、年次と月次の行き来
- 履歴検索（`e2e/expense-search.spec.ts`）: ヘッダー検索からの店名検索、収入の検索と種別フィルタ、検索条件のキーボード操作、最近の検索・保存検索の再適用
- データの書き出し（`e2e/export.spec.ts`）: `/export` から登録済みの明細がCSVでダウンロードされること、SP幅で横スクロールせずキーボード操作と44pxのタップ領域を保つこと
- レシートフォーム（`e2e/receipt-form.spec.ts`）: 手入力フォームの保存
- LINE画像intake（Convex test）: 連携済みimageの mock content 取得、未連携では取得しない、同意/グループ不足、fetch失敗、`needs_review` 下書き作成、自動登録しないこと。実LINE / 実OpenAI をCIで呼ばない。実LINE E2Eは必須にしない
- アカウント削除（`e2e/account-deletion.spec.ts`）: `/settings/account/delete` からの非同期削除リクエストと status 確認
- システム管理者（`e2e/notifications.spec.ts`、`e2e/system-admin-search.spec.ts`、`e2e/system-admin-membership.spec.ts`）: 未認証での `/admin/notifications` へのアクセス制御、ユーザー・グループ検索、メンバー・権限操作
- 月収入: 設定画面の `MonthlyIncomeSettingsPanel` で登録できるが、値は集計に使わない（`docs/current-implementation.md` 10節）。専用の E2E spec は無い

## Clerk Restricted mode + Invitation 手動 QA

Clerk Dashboard で Restricted mode を有効にした状態での公開範囲検証です。

### 前提条件

- [ ] Clerk Dashboard > Settings > Restrictions で Restricted mode が ON であること
- [ ] 対象2名の invitation が、管理者画面（`/admin/invitations`）から発行済みであること（Clerk Dashboardからの発行ではない）

### QA-01: 未招待アカウントのサインアップ拒否

- [ ] 招待していない Google アカウントでアクセスする
- [ ] 「Googleでログイン」ボタンを押す
- [ ] Google認証後、アプリに戻れない（Clerk がブロックする）こと
- [ ] ブラウザのコンソールに意図しないエラーが出ていないこと

### QA-02: Invitation link からの登録

- [ ] 招待済みユーザー A に送った招待メール（Suzumemoの文面、Resendから送信）のリンクを開く
- [ ] `/invitations/accept` を経由して Google アカウントでサインアップできること
- [ ] 登録後、グループ作成画面（`/group/setup`）に進めること
- [ ] 招待済みユーザー B でも同様に確認できること

### QA-02a: 管理者画面からの招待（`/admin/invitations`）

Clerk Dev instance（staging）と本番（`APP_ENV=production`）で、システム管理者として確認する。staging は `APP_ENV=development` で運用するため Resend の実メールは送信されず、モック応答になる。実メールの受信と文面は本番で、実施者が受信できる Suzumemo に未登録の別アドレス宛に送って確認する。

staging で確認する項目:

- [ ] メールアドレスと理由を入れて送ると、Clerk Dashboardの招待に有効期限7日・`publicMetadata.source = system_admin` が付くこと（Clerkのメールは送られない）
- [ ] 送信ジョブが作られ、モック応答で `sent` になること。送信後、Convexの送信ジョブ（`transactionalEmailJobs`）の `html` / `text` が空で、`payloadJson` に招待URLが含まれないこと
- [ ] 登録済みのメールアドレス、または保留中の招待があるメールアドレスへ送ろうとすると、日本語のエラーが表示され、招待もメール送信ジョブも作られないこと
- [ ] 一覧で、招待の状態（保留中・受諾済み・期限切れ・取消済み）と、招待元（管理者・グループ・不明）、メールの送信状況が表示されること
- [ ] 取り消すと、招待メールのリンクが使えなくなること。まだ送られていない（再試行待ちなど）メールは送られないこと。グループからの招待を取り消すと、グループ側の保留中招待も取り消されること
- [ ] 監査ログに、送信・再送・取り消しが招待先メールアドレス付きで残ること

本番で未登録の受信確認用アドレス宛に確認する項目:

- [ ] 実施者が受信できる、Suzumemoに未登録の別アドレスと理由を入れて送ると、Suzumemoの文面の招待メールが届き、一覧に `保留中` で表示されること
- [ ] 再送すると、メールだけが再度届くこと（Clerkの招待が `url` を返す場合は同じ招待のまま。返さない場合は旧招待が取り消され新しい招待になる）。実際にどちらの挙動になったかを記録する
- [ ] 再送メールの有効期限の案内が、実際の期限と合っていること（既存のurlの再送は期限の日時、作り直した招待は7日間）
- [ ] 確認が終わったら、その招待を取り消すこと。そのアドレスで参加した場合は、参加したユーザー・グループの後始末をすること

### QA-02b: グループオーナーからの招待（`/settings`）

Clerk Dev instance（staging）と本番（`APP_ENV=production`）で、グループオーナーとして確認する。staging は `APP_ENV=development` で運用するため Resend の実メールは送信されず、モック応答になる。実メールの受信と文面は本番で、実施者が受信できる Suzumemo に未登録の別アドレス宛に送って確認する。

staging で確認する項目:

- [ ] グループ管理からメールアドレスを入力して招待すると、Clerk Dashboardの招待に有効期限7日・`publicMetadata.groupId` / `publicMetadata.token` が付くこと（Clerkのメールは送られない）
- [ ] 送信ジョブが作られ、モック応答で `sent` になること。送信後、Convexの送信ジョブ（`transactionalEmailJobs`）の `html` / `text` が空で、`payloadJson` に招待URLが含まれないこと
- [ ] 招待リンクから `/group/invitations/accept` の確認画面へ進み、従来どおり参加できること
- [ ] オーナーが保留中の招待を取り消すと、招待メールのリンクが使えなくなること。まだ送られていない（再試行待ちなど）メールは送られないこと

本番で未登録の受信確認用アドレス宛に確認する項目:

- [ ] グループ管理から、実施者が受信できる Suzumemo に未登録の別アドレスを入力して招待すると、Suzumemoの文面の招待メールが届くこと（Clerkの文面ではない）
- [ ] メールに招待した人の表示名・グループ名・招待URL・有効期限7日間の案内が入っていること。表示名が無いときは、招待者名やメールアドレスを出さない文面になること
- [ ] 確認が終わったら、その招待を取り消すこと。そのアドレスで参加した場合は、参加したユーザー・グループの後始末をすること

### QA-03: 登録済みユーザーの Google ログイン

- [ ] 登録済みユーザー A が「Googleでログイン」からログインできること
- [ ] Convex 認証が完了し、家計簿画面が表示されること
- [ ] 登録済みユーザー B でも同様に確認できること

### QA-04: 未認証状態での Convex 関数アクセス拒否

- [ ] ログインせずに Convex の保護対象 mutation/query を呼ぼうとする
- [ ] ConvexError("Not authenticated") が返ること
- [ ] フロントエンドでエラーが適切に表示されること

### QA-05: 他グループデータへのアクセス拒否

- [ ] ユーザー A でログインし、ユーザー B の所属グループの receipt / expenseEntry ID を直接指定する
- [ ] 取得・更新・削除が拒否されること（`groupId` が一致しない）
- [ ] 同様に category、weekSession でも拒否されること

### QA-06: ログアウト後の状態確認

- [ ] サインアウト後、/ にリダイレクトされること
- [ ] サインアウト後、保護対象ページにアクセスするとログイン画面が表示されること

## 品質基準

### Severity 定義

| レベル   | 内容                             | 対応方針             |
| -------- | -------------------------------- | -------------------- |
| Critical | 招待していない人がログインできる | リリースブロック     |
| Critical | 他グループのデータが見える       | リリースブロック     |
| High     | invited user が登録できない      | リリースブロック     |
| Medium   | ログアウト後の遷移が不正         | 修正してからリリース |
| Low      | UI 表示の軽微なずれ              | 次のPRで対応可       |

### 実行タイミング

- **公開前**: Restricted mode 有効化時
- **PR時**: Clerk設定に変更があった場合
- **定期確認**: 月1回程度の動作確認

## レポート方法

QA実施後は、以下の形式で結果を記録してください：

```
QA実施日: 2026-XX-XX
実施者: @username
対象環境: Production/Preview
結果: 全項目PASS / 1件FAIL (QA-XX)
詳細: FAILした項目の具体的な症状と対応方針
```
