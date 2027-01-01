---
name: local-dev-env
description: ローカルで pnpm run dev やE2Eを実行するとき、または .env.local を準備するときに使う。env同期・devサーバ起動・e2e:isolated の手順。
license: Apache-2.0
---

# ローカル環境を準備する

## 適用

- 新しいtask worktreeで最初の `pnpm run dev` / E2E実行前
- `.env.local` が無い・古い場合
- local Convex deploymentの作成・反映が必要な場合

## 手順

1. 新しいworktreeでは最初に `docs/development-process.md` の「Worktree作成時セットアップ」（`mise install`・依存・hook・`.env.local`・indexion digest）を実行する。Node.jsとpnpmは `mise.toml` / `package.json` が選択元
2. task worktreeへのコピーは `pnpm run e2e:env-sync -- --copy-only`（`.env.local` のコピーのみ。local Convexを選択済みならそのまま維持し、deploymentの環境変数は書き換えない）。必要な値が環境変数に揃っていて `e2e:isolated` だけを使うなら、コピーは不要。正本の場所と初回bootstrapは `docs/development-process.md` の「3. `.env.local` とローカル環境」
3. `pnpm run dev` はlocal Convex watcherとViteを同時起動する。local deploymentが無ければ作成される。起動直後に `CLERK_JWT_ISSUER_DOMAIN` 不足でFunction準備が待機してもwatcherは止めず、次の同期を実行する
4. E2E実行前に別ターミナルで `pnpm run e2e:env-sync`。Clerk publishable keyからissuerを復元し、選択中のlocal deploymentへ `CLERK_JWT_ISSUER_DOMAIN`、`APP_ENV=development`、`APP_DISPLAY_ENV=development`、mock抽出、E2Eユーザー/cleanup設定を反映する。cloud dev deploymentへ同期する場合だけ `pnpm run e2e:env-sync:cloud` を明示する
5. `pnpm exec playwright test e2e/<spec>.spec.ts --project=chromium`
6. E2E終了後はwatcherを `Ctrl+C` で停止する

CIと同じ匿名使い捨てbackendで走らせる場合（CIで失敗したspecの再現を含む）は、自分が起動したwatcherを止めて `pnpm run e2e:isolated -- e2e/<spec>.spec.ts` を使う。別の作業と並行させてよい条件と別ポートの指定は `docs/development-process.md` のFunctional E2Eに従う。`CONVEX_AGENT_MODE=anonymous` のlocal deploymentが起動し、現在のworktreeの `convex/**` をpushしてからspecが走る。正常終了時はbackendを停止し、`.env.local` を実行前の状態に戻す。ただしローカルでは状態が `.convex/local/default/` に残り、前回のDBデータやcredentialが残る場合がある。このディレクトリは通常の `pnpm run dev` のlocal deploymentの状態も持っているので、消すと通常のlocal DBとcredentialも失われる。完全にクリーンな状態で試すときは、先に別の場所へ退避してから消し、終わったら戻す。

異常終了後、`.env.local.e2e-isolated.bak` だけが残っていれば、次回の実行でそのまま退避ファイルとして使い、終了処理で復元する。`.env.local` もある場合は両方を変更せずに起動を中止する。同じworktreeで実行中の処理がある場合は終了を待つ。両方が残っていれば、ローカルで内容を確認し、原本以外を安全な場所に退避して原本を `.env.local` に戻す。原本を判断できない場合はどちらも変更しない。

## 注意

- secretやissuerの実値をchat・Issue・PR・log・commitへ出さない
- Devin等のセッション環境では、セッション側の `VITE_CONVEX_URL`（cloud dev向けの値）がprocess環境として残り、`.env.local` のlocal向け値を上書きしてViteがcloudを見る場合がある。local Convex（`node scripts/start-ci-convex.mjs --probe` のanonymous backend等）でViteを起動・UI検証するときは、起動コマンドに `VITE_CONVEX_URL=http://127.0.0.1:3210` を明示して環境変数の取り違えを防ぐ
- `.env.local` が無いだけで「ローカルE2Eを実行できない」と判断しない。`pnpm run e2e:isolated` は `CLERK_SECRET_KEY`・`VITE_CLERK_PUBLISHABLE_KEY`・`E2E_CLERK_USER_EMAIL`・`E2E_CLERK_USER_ID` を環境変数から取り、無いものだけを `.env.local` から補う。backendの起動と疎通だけを先に確かめるなら `node scripts/start-ci-convex.mjs --probe`
- クラウドセッションでは `*.ingest.sentry.io`・`api.convex.dev`・`img.clerk.com` への通信がnetwork設定で拒否されることがあるが、テスト結果には影響しなかった
- 背景で起動したdevサーバー（vite等）は、外側のshellを止めてもnodeが残ってポートを握り続けることがある。自分が起動したものに限り、`lsof -iTCP:<port> -sTCP:LISTEN` でPIDを確かめて止める
- Macがスリープすると（蓋を閉じる等。`caffeinate -i` でも防げない）、E2Eや待機が壊れる。スリープは `pmset -g log` の `Entering Sleep` で確かめられる
- Windowsの既知パターン: Convex CLIが設定成功後の終了処理だけassertするケースでは、成功メッセージだけでPASSにせず最後のcleanup認証HTTPが200になるまで確認する
- push前ゲートとE2Eのbackend構成は `docs/development-process.md#functional-e2e`、環境変数は `docs/environment-variables.md` を参照する。ローカルでの手順は本ファイルで完結する
