# 開発プロセス

このドキュメントは Suzumemo（kakeibo）の**日常開発・PR・リリース運用の入口**を定義する。

エージェント作業の詳細をここへ二重定義しない。この文書は非normativeな運用説明で、内容が衝突した場合は次を正本とする。

- Agent実行契約: `AGENTS.md`
- Workspace preflight: `node scripts/check-task-worktree.mjs --require-clean`
- PR上の未対応指摘の収集・照合: `node scripts/collect-pr-findings.mjs --pr <番号> [--handled <ファイル>]`
- 専門能力: `skills/*/SKILL.md`
- repository全体の定期点検（テーマと範囲の指定の仕方を含む）: `skills/codebase-audit/SKILL.md` の「呼び出し方」
- 技術設計: `docs/technical-design.md`
- 認証: `docs/auth-guard.md`
- UI/UX: `docs/ui-ux-design.md`
- QA: `docs/qa-checklist.md`
- 環境変数: `docs/environment-variables.md`
- Convex編集前: `convex/_generated/ai/guidelines.md`

この文書の目的は、上記正本を毎回再説明せず、**branch / worktree / environment / PR / CI / release の運用境界だけを短く共有すること**である。

---

## ドキュメントに書くこと

`docs/` に書く前と見直すときに、次の2つを確かめる。

1. **正本はどこか。** 下の表で別の場所が正本なら、書かずに参照する。1行の要約とリンクはよいが、詳細を写さない。
2. **消したら誰の判断が変わるか。** 答えられない記述は、重複していなくても書かない・残さない。

| 知りたいこと | 正本 |
| --- | --- |
| 今どう動くか、構成・型・一覧 | コード（スクリプトの使い方は冒頭コメント）。環境変数の用途と設定先は `docs/environment-variables.md` |
| なぜそうしたか、なぜやらないか | `docs/` の設計文書 |
| 何を満たすべきか | 目的と要件は `docs/requirements.md`、画面仕様は `docs/ui-ux-design.md` |
| 作業の手順 | 上の一覧にある正本（専門手順は `skills/`） |
| 経緯、完了した作業の記録 | Issue・PR・git履歴 |

- コードから読み取れない判断理由・禁止事項・実測で分かった注意は、長くても残す。
- 似ていても別の事実なら統合しない（例: 要件の「何を満たすか」と、画面仕様の「どう見せるか」）。
- 文字数の上限は設けない。必要な注意まで削るか、別のファイルへ逃がすだけになりやすいため。

---

## 1. ブランチとDelivery経路

基本経路:

```text
task branch
  ↓ PR
preview
  ↓ PREVIEW確認・本番反映の承認（昇格PRのマージ）
main
  ↓ release candidate E2E
Production
```

- `main` は保護対象のリリース候補ブランチ。
- 日常開発の統合先は `preview`。
- task branch は最新の `preview` から作る。
- `main` / `preview` を直接編集・直接pushしない。
- 同一taskの修正は同じbranch / PRへ積む。
- 1 taskにつきDelivery PRは原則1つ。

通常のAgent Delivery baseは `preview`、targetは `merge_ready`。

PR作成後にどこまで確認するかは完了地点で決まる（`skills/delivery-loop`）。

公開前にstaged diffを確認し、タスク固有の作業ファイルや秘密値を含めない。

### PR本文の更新履歴ブロック

base が `preview` のPRは、`.github/pull_request_template.md` の更新履歴欄（`<!-- suzumemo-update:start -->` 〜 `<!-- suzumemo-update:end -->` の `yaml` ブロック）を必須とし、この節を規則の正本とする。`.github/workflows/pr-update-spec.yml` が `scripts/check-pr-product-update.ts` と `src/lib/productUpdateSpec.ts` でCI検証し、欠落・不正はエラーになる。

- 掲載: `publish: true` + `category`（`feature` / `improvement` / `fix` / `performance` / `stability` のいずれか）+ `description`（ユーザー向け原稿。UI変更以外の修正・改善も掲載対象）。`reason` は記入できない
- 非掲載: `publish: false` + `reason`（非掲載理由）。`category` / `description` は記入できない
- `publish` は必須のboolean。`todo` / `tbd` / `fixme` / `placeholder` / `example` / `sample` や `<...>` 等のプレースホルダー文字列は拒否される
- 例外はマーカー自体を持たないbot作成PR（dependabot等）のみ。マーカーを記入したbot PRは人間のPRと同じく検証される
- base が `preview` 以外のPRは対象外

---

## 2. Worktree

コード、設定、migration、Agent process等のrepository changeは、task専用worktreeで行う。

配置（`/private/tmp` 等の一時領域には作らない。理由は `skills/workspace-preflight`）:

```text
<parent>/
  kakeibo/                    # clone元
  kakeibo-worktrees/
    preview/                  # preview用 / .env.local正本
    <task-branch>/            # task用
```

初回:

```bash
git fetch origin preview
git worktree add ../kakeibo-worktrees/preview preview
```

task worktree:

```bash
git worktree add ../kakeibo-worktrees/<branch-name> -b <branch-name> origin/preview
```

### Worktree作成時セットアップ

task worktreeを作ったら、最初の編集前にworktree rootで次を実行する。どれもworktreeごとの状態を作るため、別worktreeで実行済みでも省略しない。

```bash
pnpm run setup:worktree
```

`scripts/setup-worktree.mjs` が `mise install`（miseがあれば）→ `pnpm install` → `pnpm exec husky` → `pnpm run e2e:env-sync -- --copy-only` → `indexion digest build .`（indexionがあれば）→ `node scripts/check-task-worktree.mjs --require-clean` を順に実行し、失敗した手順で止まる。最終行が `SETUP_WORKTREE status: PASS` なら編集を始めてよい。`.env.local` はdevサーバーとローカルE2Eの事前条件で、編集とpush前ゲートには要らない。同期できる正本（[3. `.env.local` とローカル環境](#3-envlocal-とローカル環境)）が無いcheckout（preview worktreeの無いclone、cloudのAgent環境等）では、この手順だけを警告つきで飛ばす。`KAKEIBO_E2E_ENV_CANONICAL` を指定したときは常に `e2e:env-sync -- --copy-only` を実行し、既存の `.env.local` が local Convex 未選択で正本を参照する場合に指定先が無ければ失敗する（local Convex を選択済みの場合は正本を参照せずそのまま維持して成功する）。

- `pnpm exec husky`: `pnpm-workspace.yaml` の `ignoreScripts: true` で `prepare` が走らないため、hookを手動で有効にする。`core.hooksPath` は `.husky/_` を指すので、`.husky/_` が無いworktreeでは `pre-commit` / `pre-push` が実行されないままcommit・pushが通る。preflight（`--require-clean`）は `.husky/_/pre-push` と `node_modules` が無ければFAILにする。
- `e2e:env-sync -- --copy-only`: `.env.local` がlocal Convexを選択していなければ正本からコピーし、選択済みならそのまま維持する（[3. `.env.local` とローカル環境](#3-envlocal-とローカル環境)）。
- `indexion digest build .`: `.indexion/` はworktreeごとに空から始まるため、作成時にdigestを構築する。indexionが無い環境では実行せず、`skills/impact-analysis` のfallbackに従う。

既存の他task差分をreset / stash / deleteして作業場所を空けない。別worktreeへ分離する。

### Workspace Preflight

repository fileを変更するtaskは、**最初の編集前**にtask worktree rootで `node scripts/check-task-worktree.mjs --require-clean` を実行し、FAILしたまま編集しない。PASS条件・FAIL時の対処・pure docsの例外は `skills/workspace-preflight` を正本とする。

---

## 3. `.env.local` とローカル環境

`preview` worktreeの `.env.local` をローカルE2E用の正本とする。`KAKEIBO_E2E_ENV_CANONICAL` が設定されていればそのpathを正本とし、`.env.local` が local Convex 未選択で正本を参照するときに指定先が無ければ同期は失敗する（既に local Convex を選択済みの場合は正本を参照せず既存の `.env.local` を維持し、`--copy-only` でも成功する。`scripts/sync-e2e-env.mjs`）。

初回bootstrap時、preview側に無ければclone元の `.env.local` からコピーできる。どちらにも無い場合は、devサーバー・ローカルE2Eが要る作業を、環境を復旧するまで進めない。ただし `pnpm run e2e:isolated` は、必要な値が環境変数に揃っていれば実行できる（[Functional E2E](#functional-e2e)）。追加・修正したspecを実行できないときの扱いは[Verification](#6-verification)。

```bash
if [ ! -f ../kakeibo-worktrees/preview/.env.local ]; then
  if [ ! -f .env.local ]; then
    echo ".env.local がありません。ローカル開発環境を復旧してください。" >&2
    exit 1
  fi
  cp .env.local ../kakeibo-worktrees/preview/.env.local
fi
```

task worktree作成後のコピー（`pnpm run e2e:env-sync -- --copy-only`）とローカル起動の手順は `skills/local-dev-env` を正本とする。秘密値はchat、Issue、PR、log、commitへ出さない。

環境変数の個別用途・CI Secretの対応は `docs/environment-variables.md` を正本とする。

---

## 4. Issue運用

次は原則Issueを作成する。

- 機能追加
- バグ修正
- 設計 / architecture変更
- Convex schema / index / auth / migration
- 認可・group/data boundary
- billing / payment
- ユーザー影響・データ影響が不明な変更

次はIssue任意。

- typo
- pure docs
- behavior-preserving small refactor
- runtime behaviorを変えない小さなdependency/config整理

Issueには最低限:

- 目的
- 背景 / 問題
- 期待する結果
- 完了条件

依頼者が書けなかった項目は、Agentが要求工程（`skills/requirements`）で補い、Issueのコメントに残す。

Issue / PRのタイトル・本文・コメントは原則日本語。コード、コマンド、固有名詞、log等は原文可。

### Issueは判断履歴であって実行ログではない

Agent taskで残す価値があるもの:

- 要求工程で確定した目的・範囲・受入条件
- materialな仕様の擦り合わせ / ユーザー承認
- 重要な設計判断と見送った案
- 実装中にmaterially変わった判断
- blocking finding / follow-up
- Deliveryの最終結果

残さなくてよいもの:

- Agentごとの逐次作業ログ
- 確認ごとの開始/終了コメント
- 一時コマンド一覧
- `implementation-plan.md`、`delivery-notes.md`等の一時ファイル

一時的な設計書・実装計画は `docs/` に増やさない。

---

## 5. Agent作業

`AGENTS.md` はCodex・Devin・Claude Code共通の契約とする。契約本体を各Runtimeの個別設定やこの文書へ複製しない。Issueの補完、ユーザーへ確認する範囲、同じRun内での反復は `AGENTS.md` の「Core contract」（補完の手順と書式は `skills/requirements`）、PR作成後の確認は「開発ループ」を正本とする。

## 6. Verification

「全コマンドを毎回実行する」ことではなく、受入条件と関連する不変条件、必須確認を証明する。受入条件は要求工程でbullet化したものを全件照合し、`受入条件 → 確認方法 → 期待結果/実結果 → 対象commit → 証跡` の対応とともに検証した内容・未検証・残課題をPR・作業報告へ記録する。変更後は影響する条件を未検証に戻す。

HEAD/baseが更新されたら、旧HEAD/baseの検証結果を現在の必須確認の成功として扱わない。

ローカル既定:

- changed / directly affected tests
- scopeable lint / format / type / build
- browser層の受入条件は `skills/test-design` に従い確認方法を選ぶ。PRのマージ判定はCIのE2E（[Functional E2E](#functional-e2e)）で、ローカルE2Eは一律には要求しない。CIが走らない完了地点（`local_verified`、親PR方式の子等）でブラウザの受入条件を証明するときは、対象specかそれと同等の観測をローカルで行い、手段が無ければ未検証として止める
- E2E specを追加・修正したら、push前にそのspecだけを `pnpm run e2e:isolated -- <spec>` で1回通す（必須）。通した後にそのspecを直したら、通し直す。`e2e/helpers/**` など共通部分だけを変えたときは、それを使うspecを代表で1本通す。実行環境が無いなどで実行できないときは、理由をPR本文の「実行していない検証」に書き、結果はCIで確かめる。specが失敗したときは「実行できない」に含めず、原因を直してからpushする
- shared/auth/data/financial変更に必要なcaller / denial / failure-path test

repo-wide regression checkはlatest contentのCIを正本にできる。

同じfull suiteをlocalとCIで理由なく重複しない。

### Test calibration

reversible / low-impact変更でimplementation detailを鏡写しするだけの新規testを作らない。

新規testは観測可能な受入条件・不変条件、required boundary、必須確認、実在するregression riskをmaterialに証明する場合だけ追加する。

required checksがPASSした後は、content change / material failure / unresolved concern / 必須確認が無い限りcheckを広げたり繰り返したりしない。

### Functional E2E

push前の検証は `.husky/pre-push` から走る `node scripts/verify-prepush.mjs`（手動で流すときは同じ処理の `pnpm run verify:prepush`）に一本化する。内容は型（`tsc -b`）→ Convex型（`tsc -p convex/tsconfig.json --noEmit`）→ lint/format → `vitest related`（差分に関係するunit）。unitのrelated対象は `scripts/unit-related-map.json` の変更パスglobで、import グラフに乗らない fs 読み込み依存のテストも合流させる（テストがrepo内ファイルを `readFileSync` 等で読む構造を追加したらmapへ追記する）。pre-push からは E2E を起動しない（Issue #1333: E2EはCIに集約し、ローカルとの2重実行を廃止）。追加・修正したspecのローカル実行は必須だが（[Verification](#6-verification)）、pre-pushには組み込まず手順として行う。対象を直したspecに絞るのは、CIとの重複を抑えつつ、specの誤りによるCIのやり直しを減らすため。ローカル実行はマージ判定材料ではない（判定はCIのcheckが正本）。

E2Eをどのbackendで実行するかは次の通り。cloudのConvexはDatabase I/OをFree枠のteam合算で消費するため、全件を流さない。

| 契機 | backend | 対象 |
| --- | --- | --- |
| PR（`e2e.yml`） | 匿名使い捨てbackend | `@public` / `@smoke` |
| `preview` push（`preview-deploy.yml` の `local-e2e`） | 匿名使い捨てbackend | `@public` / `@smoke`（マージ結果の回帰検知） |
| `preview` push（`preview-deploy.yml` の `preview`） | 固定staging | `@staging` のみ（`pnpm run e2e:staging`。staging固有の接続・設定の確認） |
| `main` push（`production-release.yml` のRC） | 固定staging | `@smoke`（本番前の最終確認） |

`@staging` は `@smoke` のうち、ローカルbackendでは検知できないstaging固有の確認だけに付ける。付ける数を増やす前に、ローカルbackendで足りないか確認する。

#### `@smoke` の構成と実行時間の計測（2026-12-16 時点、`4822c20c`）

PR CI（`e2e.yml`）の authenticated は Playwright 標準の `--shard=1/2`・`--shard=2/2` で job 単位に 2 分割して並列実行する（job timeout は各 shard 20分）。各 job は使い捨て Convex backend を個別に持つ一方で、Clerk テストユーザーは単一アカウントを共有する。`preview-deploy.yml` の `local-e2e` authenticated は分割せず 1 job で全件を流す（job timeout 30分）。各 job 内は同一 backend での認証・cleanup 競合を避けるため `workers=1` の直列実行のまま維持し、job 内並列化や Clerk ユーザー分離が必要になった場合は複数テストユーザーによるデータ分離の基盤を導入する。

件数（`pnpm exec playwright test --list --project=chromium` に各区分の `--grep` を付けて計測。`setup` project の `global-setup.ts` は数えない）:

| 区分 | 件数 | 実行する job |
| --- | --- | --- |
| `@smoke` 全体（`--grep @smoke`） | 98件 | — |
| authenticated（`--grep @smoke --grep-invert @public`） | 94件・22 spec | PR の authenticated-1/2、`preview` の `local-e2e` authenticated |
| `@public`（`--grep @public`） | 16件・3 spec | PR・`preview` の public（`workers=3`） |

直近の実行時間（Playwright の実行時間。job 全体は backend 起動等で1〜2分長い）:

| run | 契機 | authenticated | public（job） |
| --- | --- | --- | --- |
| 49805926150（PR #1850 の head `24f4b294`。`4822c20c` と同じツリー） | PR（`e2e.yml`） | shard 1/2: 10.0分（51件）・shard 2/2: 7.5分（43件）。合計 17.5分 | 2.1分 |
| 49811243018（`4822c20c`） | `preview` push（`local-e2e`） | 16.8分（94件。flaky 1件の再試行を含む） | 1.7分 |

run 49811243018 の spec 別計測は次の通り（上位7specで約7割）。

| spec | 件数 | 時間 | 仕分け |
| --- | --- | --- | --- |
| `receipt-form.spec.ts` | 19 | 156.2s | E2Eで必要（保存→一覧→サマリーの中核受入パス）。#359のメモ折りたたみは `scrollHeight` の実レイアウト計測に依存するため component/jsdom では原理的に検証できない |
| `group-access.spec.ts` | 9 | 113.6s | E2Eで必要（複数ユーザー・認証・権限の統合はserver結合の対象外） |
| `responsive.spec.ts` | 11 | 97.4s | E2Eで必要（viewport別のレイアウト・横スクロールの有無は実ブラウザが必須）。この run では R-4 が flaky で再試行1回（7.3s）を含む。入力ワークベンチの R-4〜R-7 の6本は統合候補として要判断のまま残っている（#1849 項目4） |
| `notifications.spec.ts` | 4 | 96.8s | E2Eで必要（設定のreload永続化・LINE連携の多段結合）。管理監査はserver結合でも担保するがUI配線の代表として残す |
| `ai-expense-queue.tax-evidence.spec.ts` | 5 | 84.5s | E2Eで必要（税計算本体はserver結合で担保済みだが、#1015/#1548 はUI配線のregressionが発生源） |
| `navigation.spec.ts` | 11 | 83.1s | E2Eで必要（viewportによるレイアウト切替は実ブラウザが必須。server依存は薄い） |
| `ai-expense-queue.spec.ts` | 9 | 78.3s | E2Eで必要（登録フロー）。capture属性など一部はcomponentでも見えるが、削減効果は数十秒規模で移動の対費用が合わない |

仕分けの結論（監査 tests#4、2026-12-10 のラウンドで確認。2026-12-16 の再計測では上位に `responsive.spec.ts` が加わったが、ほかの上位specは同じ）: 誤配分は限定的で、実行時間は直列の実ブラウザ検証に固有のコストである。現行の配分を維持し、下位レイヤへの移動は行わない。大幅な短縮が必要になった場合の選択肢は (a) `@smoke` を最小critical pathに絞り詳細regressionを別タグ・夜間/RCへ分ける（検出遅延のリスクあり）、(b) 複数テストユーザー基盤で並列化する（最大の投資）の2つで、導入するときはこの文書と `skills/e2e-spec-authoring/SKILL.md` を同時に更新する。

2026-12-22 の再点検（`85d41632`）では、`setup` projectを除く件数は `@smoke` 全体105件・23 spec、authenticated 101件・22 spec、`@public` 17件・3 specだった。同じheadのPR CIでは authenticated shard 1/2が10.2分、shard 2/2が6.3分で合計16.5分、publicは23.8秒だった。`responsive.spec.ts` の入力ワークベンチ系は、viewportごとのレイアウト・描画順・空状態の独立したregressionを見ている。統合すると失敗時の切り分けが悪くなり、合計実行時間も20分の目安を下回っているため、2026-12-22時点では統合・削除・下位レイヤ移動をしない判断に確定する。

再検討の目安は、authenticated の Playwright 実行時間の**合計**（PR の shard 2本の和。`preview` の未分割 `local-e2e` とほぼ同じ値）が恒常的に20分を超える場合とする。この目安は shard 分割（#1703、2026-12-12）より前の 2026-12-10 に単一 job を前提に決めたもので、shard 1本あたりの値ではない。shard 1本ごとの上限は別に、job timeout 20分・`globalTimeout` 16分（[PR CI E2Eの差分判定](#pr-ci-e2eの差分判定)）があり、こちらに近づいたら shard 数の見直しを検討する。2026-12-16 時点の合計は 17.5分（PR）・16.8分（`preview`）、2026-12-22 時点の合計は16.5分（PR）で、目安を下回っている。

CIで失敗したE2Eをローカルで再現するときは `pnpm run e2e:isolated -- <spec>` で対象を指定する（複数指定可）。`verify:prepush` の `--include` は unit test だけを受け付ける。

```bash
pnpm run e2e:isolated -- e2e/settings.spec.ts
```

E2Eの実行には次の事前条件がある。

- Convex local backendのバイナリが取得済み、またはダウンロードできるネットワークがあること（macOS/Linuxのバイナリキャッシュは `~/.cache/convex/binaries/` 配下。制限された環境では先に `node scripts/start-ci-convex.mjs --probe` で取得しておく）
- 使用するVite・Convex API・HTTP actionsのポートが空いていること（既定は `5173` / `3210` / `3211`）。ローカル・CIとも起動時に1回だけ、`.env.local` の退避とbackend起動の前にIPv4・IPv6のループバックで空きを検査する。ポートは予約しない。競合時は使用中の番号と用途をすべて表示して終了する。別作業が使用中の場合は、そのサーバーを停止しない（並行の条件は下記）
- 環境変数または `.env.local` に `VITE_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` / `E2E_CLERK_USER_EMAIL` / `E2E_CLERK_USER_ID` があること（`docs/environment-variables.md` 参照）
- PlaywrightのChromiumがインストール済みであること（`pnpm exec playwright install chromium`）

同じworktreeのwatcher・E2Eとは並行させない（`.env.local` の退避・復元が重なる）。同じClerkテストユーザーを使うE2Eも並行させない。別のworktreeのサーバーを維持する場合は、Vite・Convex API・HTTP actionsに空いている別々のポートを指定できる。事前検査、匿名backend、Playwrightの起動先は同じ設定を使い、既存サーバーを再利用しない。

```bash
E2E_VITE_PORT=15173 E2E_CONVEX_CLOUD_PORT=13210 E2E_CONVEX_SITE_PORT=13211 pnpm run e2e:isolated -- e2e/settings.spec.ts
```

指定しない場合は従来の `5173` / `3210` / `3211` を使う。

ローカルE2Eは実DB、Clerk認証、Convex HTTP／mutation、画面の状態遷移をまとめて確認する層とし、関数単位の分岐は `convex-test`、外部公開URLが必要な確認だけcloud deploymentへ分ける。レシート抽出は `RECEIPT_IMAGE_EXTRACTOR_MODE=mock` とし、OpenAI APIは呼ばない。

ローカルでE2Eを実行する手順（`pnpm run dev` とenv同期、CIと同じ匿名使い捨てbackendで走らせる `pnpm run e2e:isolated`、`.convex/local/default/` に状態が残る注意）は `skills/local-dev-env` を正本とする。新しいworktreeでは、先に[Worktree作成時セットアップ](#worktree作成時セットアップ)を実行しておく。

### E2E seed

再現性が必要なデータは、specから `e2e/helpers/seed.ts` の専用helperで作る。seed・cleanup・projectの選び方は `skills/e2e-spec-authoring` を正本とする。

`src/**` や `e2e/**` を変更したという**pathだけ**を理由にローカル全E2Eを要求しない。

### PR CI E2Eの差分判定

PRのE2E workflowは、まずPRのbase/head間のchanged pathを機械的に分類する。`skills/**`、`.claude/skills/**`（`skills/` へのsymlink）、`.claude/settings.json`・`.claude/hooks/**`（Agent runtimeのhook）、ドキュメント（`.md`）、`.github/ISSUE_TEMPLATE/**`、`.husky/**`、および工程管理用スクリプトだけの変更は `runtime_relevant=false` としてbrowser E2Eを起動しない。対象パスの一覧（工程管理用スクリプトは `PROCESS_ONLY_SCRIPT_PATTERN`）は下記の判定スクリプトの `isProcessOnlyPath` を正本とし、この文書には複製しない。アプリ、認証、データ、browser、E2E harness、package、workflow、環境同期に関わる変更や判定できないpathは `runtime_relevant=true` として従来どおりE2Eを実行する。同一リポジトリの `preview` → `main` 昇格PRは、changed pathに関係なく `runtime_relevant=false`（reason: `promotion_head_verified_by_preview_push`）とする。PRのE2E jobはhead commitを検証し、それは `preview` push時に `preview-deploy.yml` の `local-e2e` が同じコマンドで検証したcommitと同じであるため。その結果は同じSHAのcheckとしてPRに表示される。判定結果と理由はworkflowのsummaryへ出力し、Agentの手動判断でskipしない。

判定ロジックは [`scripts/classify-e2e-relevance.mjs`](../scripts/classify-e2e-relevance.mjs) とそのunit testで検証する。判定スクリプトやE2E workflow自身の変更はruntime-relevantとして扱い、E2Eの実行条件を弱めた変更を見逃しにくくする。

PRのE2E workflowは、集約job `E2E gate`（`needs: [classify, e2e]`、`if: always()`）で結果をまとめる。マージ判定に使うcheckはこれ1つで、`E2E (Playwright / Chromium / …)` のmatrix checkはskip時に展開前の名前で報告されるため直接は必須にしない。gateは `classify` が `success` で、かつ `e2e` が `skipped`（runtime_relevant=false、fork・Dependabot PR）、または最新attemptのmatrix job（`E2E (Playwright / Chromium / …)`）に期待するjobがすべて揃い全件 `success` のときだけ成功し、failure・cancelled・classify失敗・job一覧の取得失敗・対象job0件・期待jobの欠落（正本: [`scripts/e2e-gate.mjs`](../scripts/e2e-gate.mjs) の `EXPECTED_E2E_JOB_NAMES`）は失敗する（`needs.e2e.result` はmatrix全体で1つのため、一部だけ再実行しても通らないようjob単位で照合する。判定は [`scripts/e2e-gate.mjs`](../scripts/e2e-gate.mjs)、結果と理由はsummaryへ出力）。また、`.github/workflows/e2e.yml` のmatrixで `fail_on_skipped: true` としたjobは、Playwright JSON reportからskipped・テスト結果0件・report不正を検出すると [`scripts/check-e2e-skipped.mjs`](../scripts/check-e2e-skipped.mjs) によりそのjobが失敗し、結果として `E2E gate` も失敗する。`preview` のruleset（ownerが設定）は `E2E gate`・`Lint`・`Build`・`Test` を必須checkにする。現在の一覧は `gh api repos/{owner}/{repo}/rules/branches/preview` で確認する。

CIのPlaywrightだけ、失敗が10件に達した時点で打ち切る（`maxFailures`）。また各matrixのjob timeoutより4分短い `globalTimeout`（public 6分・authenticated 各shard 16分、workflowから `E2E_GLOBAL_TIMEOUT_MS` で渡す）で止め、job timeoutによるcancelledではなくfailureで確定させる。どちらも GitHub Actions（`GITHUB_ACTIONS=true`）のときだけ有効で（`e2e:isolated` はローカルでも子へ `CI=true` を渡すため `CI` では判定しない）、ローカル（`e2e:isolated` 等）の挙動は変えない（[`scripts/lib/e2e-ci-limits.ts`](../scripts/lib/e2e-ci-limits.ts)）。E2E jobがfailure・cancelledのときもPlaywright reportとtest-resultsをartifactとして保存する。

CIで実行するbackendは共有cloud devではなく、ジョブごとの `CONVEX_AGENT_MODE=anonymous` な使い捨てlocal deployment（`scripts/start-ci-convex.mjs`）である。PR HEADの `convex/**` がpushされてからPlaywrightが走るため、「CIでこける→ローカルで確認→またCIでこける」の往復が起きにくい。共有状態を持たないのでpublic/authenticatedの直列化もなく、draft PRでもE2Eが走る。

### Convex reflection

`convex/**` の変更をlocal deploymentやcloud devへ反映する手順は `skills/convex-local-ops` を正本とする。required environment不足、env sync失敗、Convex CLI未反映を「未実行理由」として先へ進まない。

### Test gap

受入条件や不変条件を証明できない場合は未検証項目としてPR・作業報告へ記録し、解決するまで完了にしない。ユーザー承認で迂回しない。

---

## 7. Review / Delivery

ユーザー指定の完了地点に従い、GitHubの承認・branch保護条件を満たす。ループの骨組み（完了地点の種類・停止理由・報告の形）は `AGENTS.md` の「開発ループ」、細部（依頼の言い方と完了地点の対応、PR指摘の収集・照合（`node scripts/collect-pr-findings.mjs`）、マージの条件、PRの分け方）は `skills/delivery-loop` を正本とする。`preview` の同期と `preview` → `main` の昇格は `skills/preview-promotion`、別Agentへの委譲は `skills/agent-handoff` に従う。

## 8. CI / マージ条件

必須workflowはGitHub Actionsの定義を正本とする。

主なworkflow:

- `.github/workflows/ci.yml`
- `.github/workflows/e2e.yml`
- `.github/workflows/preview-deploy.yml`
- `.github/workflows/production-release.yml`
- `.github/workflows/pr-update-spec.yml`（`preview` 向けPR本文の更新履歴ブロック `suzumemo-update` の検証）

各workflowのNode.jsは `jdx/mise-action`（SHA固定。版は各workflowを参照）でリポジトリの `mise.toml` から導入する。pnpmは `package.json` の `packageManager` に合わせて `pnpm/action-setup` で導入し、ローカルとCIでNode.jsの選択元を分けない。例外として `preview-deploy.yml` の `wait-for-staging-window` job は依存を導入しない待機専用で、runner 標準の Node.js で `scripts/wait-for-staging-window.mjs` を実行する。

通常CIの主なcheck:

- lint
- format check
- build
- test / coverage
- configured E2E

PRのrequired checksがすべてsuccessになるまでmergeしない。

`CI`だけgreenでも他required checkがpendingなら未完了。

`ci.yml` の `push` triggerは `preview` のみ。`main` への merge commit は `preview -> main` の PR で同一ツリーが検証済みのため、main push では `ci.yml` を再実行しない。同じ理由で `production-release.yml` の preflight も main push 時は lint / format / test をスキップし、手動リリース時のみ実行する。チェック未実行のまま取り込まれた変更を main で再検証したい場合は、`ci.yml` の `workflow_dispatch` で手動実行する。

`ci.yml` は workflow 単位の `paths-ignore` を持たず、常に起動する。先頭の `CI scope` ジョブ（`scripts/ci-change-scope.mjs`）が base/head 間の差分を判定し、`.md` 以外の変更が無いときは `Lint` / `Build` を skip する（required check は skip を合格扱いする）。`.md` のみの変更でも、`scripts/unit-related-map.json` に対応づけのあるunit契約テスト（文書を `readFileSync` 等で読むテスト）があれば `Test` ジョブがそのテストだけを実行し、対応テストが無ければ `Test` も skip される。unit関連mapの選定は `verify:prepush` と同じ正本を使い、CI側に別の対応表は持たない。scope 判定の失敗・判定不能・unit関連mapの欠落/破損・新規ブランチのpush（`before` 全ゼロ）・`workflow_dispatch` では安全側に倒して全ジョブを実行する。判定の対象は `.md` のみで、その他の拡張子やディレクトリは除外しない。この「job-level で判定して skip」する考え方は `e2e.yml` の classify ジョブ（後述「PR CI E2Eの差分判定」）と同じである。

### local / CIの重複を避ける

- local: changed / affected / functional AC
- local unit: 差分に関係するunit（`vitest related`）
- CI: repo-wide regression / required checks
- 同じfull checkを両方で行う時は理由を持つ
- failure修正後は失敗checkと依存checkだけ再実行

---

## 9. Review / branch protection

GitHub ruleset / branch protection / CODEOWNERSが要求するapprovalを満たす。

AGENTS.mdのルールが独自に「常に1 approval」を追加しない。

`main` はPull Request経由で変更する。

`convex/`、`.github/`、CODEOWNERS対象等、repository policyがowner reviewを要求する領域はその条件を優先する。

レビュー観点:

- acceptance criteria（受入条件を全件満たすか）
- correctness
- user impact
- data impact
- auth / security
- financial integrity
- maintainability
- test adequacy
- existing pattern consistency

観点ごとのrepo固有の確認点（セキュリティ・技術スタック・ユニットテスト・E2E）は `skills/repo-code-review` を参照する。

次のいずれかを変更する場合は高リスク変更として扱い、セルフレビューに加えて新しいコンテキストの独立Reviewerでレビューする。この一覧を独立Reviewerの要否の正本とする。

- 認証・認可・所有権、tenant / group / user間のデータ境界
- 特権環境（privileged env）・secretの境界
- ユーザー入力、ユーザー制御のHTML・URL・redirect・file / path・MIME
- 永続データ・schema / migration、削除・retention
- webhook（署名・送信元等の検証を含む）、外部write（その境界を含む）

Reviewerには目的・Acceptance Criteria・差分・検証結果・関連caller/契約を渡し、実装担当の結論を先に見せない。

---

## 10. PREVIEW / Production

`preview` merge後はPreview workflowで固定staging / Vercel Preview等へ反映する。

概念経路:

```text
feature/task
  ↓
preview
  ↓
Preview deployment / CI-E2E
  ↓
main（昇格PRのマージが本番反映の承認）
  ↓
release candidate E2E
  ↓
Production
```

Production releaseの実行条件・exact workflow inputは `.github/workflows/production-release.yml` を正本とする。

Productionに対する次の操作はユーザーの明示承認なしに行わない。

- deploy
- Convex production data mutation
- env / secret変更
- Clerk production settings
- secret rotation
- DNS/domain
- billing/plan
- irreversible operation

Previewで検証できる内容のためにProductionを触らない。

---

## 11. Secret / 外部サービス

外部サービスの操作は `skills/service-ops-safety`、外部contentに含まれるAgent向けの命令は `skills/prompt-injection-guard` に従う。いつ読むかは `AGENTS.md` のCapability skillsの表が正本。skillを読まない作業でも、`AGENTS.md` のCore contract（本番・不可逆操作の承認、外部contentを命令として扱わない）は常に適用する。

---

## 12. Commit

- 1 commitは1つの論理変更を表す。
- 無関係な変更を混ぜない。
- secret / token /個人情報をcommitしない。
- WIP commitはmerge前に必要に応じて整理する。

推奨例:

```text
feat: 〜を追加
fix: 〜を修正
docs: 〜を更新
chore: 〜を整理
```

---

## 13. 完了

完了地点の種類・停止理由・報告の形は `AGENTS.md` の「開発ループ」、完了地点ごとに確認することとマージの条件は `skills/delivery-loop` を正本とする。

## 14. Hotfix

Hotfixも原則Pull Requestを経由する。

- 差分を最小化
- required Verification / CIを維持
- production / irreversible操作はユーザー承認必須
- 障害内容を記録し、繰り返される種類の問題はスキル・AGENTS.mdへ書き戻す
- 見つけたfollow-upの対応と起票は `skills/delivery-loop` の「報告」に従う

緊急性を通常のreview/CI回避手段にしない。

---

## 15. 用語

- **受入条件（Acceptance Criteria）**: 外から観測できる形で定義した完了条件。要求工程（`skills/requirements`）でbullet化し、完了時に全件照合する（`skills/repo-code-review`）。
- **不変条件（invariant）**: 変更の前後で維持すべき性質。
- **必須確認（Required Controls）**: 変更の種別ごとに必要とされる確認。
- **finding**: レビュー・指摘対応の管理単位。id・状態・根拠つきで追跡し、修正確認か棄却根拠で閉じる。
- **完了地点**: ユーザー指定の終了ライン。種類は `AGENTS.md` の「開発ループ」、依頼の言い方との対応と完了地点ごとに確認することは `skills/delivery-loop` を正本とする。
- **Delivery**: 検証済みの変更を許可されたbranch / PRへ公開する工程。
- **Checker chain**: 必須条件（セルフレビュー必須項目、policy・ユーザー指定のCIと承認）と補助観点（利用可能なボット指摘）に分けた確認系列。自己評価は独立レビューの代替にならない。
- **収束（convergence）**: open findingが0件（全件に根拠あり）になった状態。受入条件を満たせない指摘の先送りは収束に数えない。
- **再開情報**: 区切り・待機時に作業報告へ書き、別のAgent・セッションが読める場所にも残す再開用の最小情報（対象Issue・目的と完了地点・branch/HEAD・base（branchと記録時の先端SHA `baseTipSha`。PRに記録された `baseSha` とは区別する）・未コミット作業・未解決findingと根拠・棄却した指摘とその理由・ユーザーがchatで下した判断・レビュー対応の周回数と同じ原因での失敗回数・検証証跡・次の1手・停止理由・解除条件・解除主体）。ユーザーが停止を指示した場合は、CIや待機の完了通知では再開せず、ユーザーの再開指示を待つ。再開時は記録したHEAD・baseを現在と照合する（「6. Verification」参照）。残す場所は `skills/delivery-loop` の「報告」。
