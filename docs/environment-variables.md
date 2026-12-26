# 環境変数一覧

このドキュメントは、kakeiboプロジェクトで使用する環境変数の一覧と設定方針を定義します。

## 概要

このプロジェクトは **DEV / PREVIEW / PROD** を分けて運用する。

- **Local**: 開発環境 (`.env.local`)
- **DEV**: 通常開発、PR単位のCI内Vite E2E、PR単位のVercel Preview
- **PREVIEW**: `preview` branch の統合確認とPROD候補確認
- **PROD**: Vercel Production環境 (本番用)

PROD 反映は `.github/workflows/production-release.yml` を正規ルートとし、`main` へのマージで承認待ちなしに実行する（詳細は `docs/production-release.md`）。

## 環境変数一覧

この一覧は、デプロイ環境・CI workflow・ローカル補助スクリプト向けに利用者が設定する変数、および workflow が設定・受け渡しを行うアプリ／テスト制御用の独自変数を対象とする。GitHub Actions 組み込み変数（`GITHUB_*`）、workflow 内のステップ／ジョブ間受け渡し変数（`CLASSIFY_RESULT`・`E2E_JOBS_FILE`・`E2E_RESULT` 等）、テストライブラリが実行時に `process.env` へ自動注入する変数（`@clerk/testing` の `CLERK_TESTING_TOKEN` 等）は一覧の対象外とする。

### LINE連携基盤関連（N2 / P1）

| 変数名 | 用途 | Local / DEV / Preview | PROD | Secret扱い | 設定場所 |
| --- | --- | --- | --- | --- | --- |
| `LINE_INTEGRATION_MODE` | LINE外部APIの切替（`mock` / `real`） | 未設定時は `mock`。既存の `mock` / `real` はCIが上書きしない | `real`（導入時に別途承認） | ❌ | Convex環境変数 |
| `LINE_LOGIN_CHANNEL_ID` | LINE Loginのchannel ID | 環境ごとに設定 | 環境ごとに設定 | ❌ | Convex環境変数 |
| `LINE_LOGIN_CHANNEL_SECRET` | LINE Login OAuth token交換用secret | 未設定または環境専用値 | 環境専用値 | ✅ | Convex環境変数 |
| `LINE_LOGIN_REDIRECT_URI` | LINE Login callback URL | 環境ごとに設定 | 環境ごとに設定 | ❌ | Convex環境変数 |
| `LINE_MESSAGING_CHANNEL_SECRET` | Messaging API Webhook署名検証用secret | 未設定または環境専用値 | 環境専用値 | ✅ | Convex環境変数 |
| `LINE_MESSAGING_CHANNEL_ACCESS_TOKEN` | LINE返信API用access token | 未設定または環境専用値 | 環境専用値 | ✅ | Convex環境変数 |

LINE Login channelとMessaging API channelは同一環境内で同一Providerに所属させる。環境間ではProvider、channel、callback URL、Webhook URL、secretを共有しない。今回のIssue #591ではchannel作成、secret設定、rotation、Production変更を行わず、変数名・責務・設定場所だけを定義する。

Local / DEV / Preview / CI では未設定時の既定を `LINE_INTEGRATION_MODE=mock` にする。preview-deploy と e2e の CI は既存の `mock` / `real` を上書きしない。人間が DEV / Preview で実LINE確認するために `real` を入れた値は、次の deploy / E2E でも維持する。secret値、channel IDの実値、callbackの実URLはGitへ保存しない。

### Clerk認証関連

| 変数名                       | 用途                           | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所                            |
| ---------------------------- | ------------------------------ | ----- | -------------- | ---------- | ---- | ---------- | ----------------------------------- |
| `VITE_CLERK_PUBLISHABLE_KEY` | フロントエンド用公開鍵         | ✅    | ✅             | ✅         | ✅   | ❌         | .env.local / Vercel Env             |
| `CLERK_SECRET_KEY`           | サーバー用秘密鍵。Convex Action から Clerk Backend API を呼ぶためにも使う | ✅ | ✅ | ✅ | ✅ | ✅ | .env.local / GitHub Actions Secret / Convex Dashboard |
| `CLERK_JWT_ISSUER_DOMAIN`    | Convex認証用JWT issuerドメイン | ✅    | ✅             | ✅         | ✅   | ❌         | Convex Dashboard / Vercel Env       |
| `E2E_CLERK_USER_EMAIL`       | E2Eテスト用メール              | ✅    | ✅             | 任意       | ❌   | ✅         | .env.local / GitHub Actions Secret  |

Clerk Dashboard の JWT template `convex` には `email`（`{{user.primary_email_address}}`）と `name`（`{{user.full_name}}`）claim が必要。未設定だと `identity.email` / `identity.name` が空になり、`users.email` / `users.displayName` が補完されない。特に `users.email` が空のユーザーはトランザクションメールの宛先解決でスキップされるため、メール通知が一切 enqueue されない。Dev / Production 両 instance で設定する。

### Convex関連

| 変数名                 | 用途                                     | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所                           |
| ---------------------- | ---------------------------------------- | ----- | -------------- | ---------- | ---- | ---------- | ---------------------------------- |
| `CONVEX_DEPLOYMENT`    | ローカル開発・分離 E2E 用デプロイメント名 | ✅    | ❌             | ❌         | ❌   | ❌         | .env.local（分離 E2E・CI は一時 `deployment.env` を `--env-file` で渡す） |
| `VITE_CONVEX_URL`      | フロントエンド用Convex接続URL            | ✅    | ✅             | 自動設定   | ✅   | ❌         | .env.local / Vercel Env / Convex deploy |
| `VITE_CONVEX_SITE_URL` | Convex HTTP エンドポイントのベース URL   | ✅    | ✅             | ✅         | ✅   | ❌         | .env.local / GitHub Actions Secret / GitHub Actions Variable / Vercel Env |
| `CONVEX_DEPLOY_KEY`    | Convex deploy key                        | ❌    | ❌             | ✅         | ✅   | ✅         | GitHub Actions Secret / Vercel Env |

| 環境                   | Convex接続先              | 主な用途                                      |
| ---------------------- | ------------------------- | --------------------------------------------- |
| Local                  | local deployment          | 通常の画面開発、local E2E、実バックエンド確認 |
| PR CI E2E              | ジョブ専用の匿名local backend | `scripts/start-ci-convex.mjs` が起動・同期・終了 |
| DEV/PR Preview         | 明示設定したcloud dev等   | 公開Webhook確認、通常のVercel PR Preview。PR CI E2Eとは別 |
| PREVIEW RC             | fixed staging deployment  | `preview` branchの統合確認                    |
| Production             | production deployment     | 本番トラフィック                              |

通常のローカル開発は `pnpm run dev` でlocal deploymentを自動作成・選択し、Convex watcherとViteを起動する。Convexだけを起動する場合は `pnpm run convex:dev` を使う。クラウドのdev deploymentを使う必要がある場合だけ `pnpm run convex:dev:cloud` と `pnpm run e2e:env-sync:cloud` を明示的に実行する。

### 招待リンク関連（グループ招待・システム招待）

| 変数名                         | 用途                                                                  | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所         |
| ------------------------------ | --------------------------------------------------------------------- | ----- | -------------- | ---------- | ---- | ---------- | ---------------- |
| `INVITATION_REDIRECT_ORIGINS`  | 招待メールのリンク先として許可する origin（カンマ区切り・完全一致） | 任意  | ✅             | ✅         | ✅   | ❌         | Convex Dashboard |

- 招待メールのリンク先（`redirectUrl`）は、この変数に列挙した origin と完全一致する場合だけ許可する。ワイルドカードやサブドメイン一致は使わない。
- 既定で許可される origin は無い。本番ドメイン・Preview ドメインとも設定が必須（未設定だと招待が「戻り先URLが許可されていません」で失敗する）。
- システム招待（管理者画面 `/admin/invitations`）の戻り先 `/invitations/accept` も同じ変数で検証する。
- `localhost` / `127.0.0.1` は `APP_ENV=development` の deployment でのみ許可する。`APP_ENV` が `production` や未設定の場合は拒否する。
- 値は `https://preview.suzumemo.jp,https://www.suzumemo.jp` のように scheme と host（必要ならport）だけを書く。パスは含めない。
- fixed Preview の `https://preview.suzumemo.jp` は `preview-deploy.yml` と `production-release.yml`（RC）が staging Convex に設定する。PROD は手動で設定する。

### OpenAI / レシート画像抽出関連

| 変数名                         | 用途                                         | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所               |
| ------------------------------ | -------------------------------------------- | ----- | -------------- | ---------- | ---- | ---------- | ---------------------- |
| `OPENAI_API_KEY`               | OpenAI API 認証キー                          | ❌    | ❌             | ❌         | ✅   | ✅         | Convex Dashboard       |
| `RECEIPT_IMAGE_EXTRACTOR_MODE` | OpenAI 呼び出しの切り替え（`mock` / `real`） | ✅    | ✅             | ✅         | ✅   | ❌         | Convex Dashboard       |
| `APP_ENV`                      | **全デプロイで必須**。実行モードの明示（`development` / `production` の完全一致）。real mode・mock・開発専用操作の許可判定に使う。表示用の環境名には使わない | ✅ | ✅ | ✅ | ✅ | ❌ | Convex Dashboard |
| `APP_DISPLAY_ENV`              | **DEV/PREVIEW RC/PROD で必須**。表示用の環境ラベル（`development` / `preview` / `production` の完全一致）。system admin の画面表示・`expectedEnvironment` 照合・管理通知payloadに使う。共有 Preview の識別にも使う（`APP_BASE_URL` の localhost フォールバック抑止、AIレシートチャットの利用制限） | 任意 | ✅ | ✅ | ✅ | ❌ | Convex Dashboard |

### トランザクションメール (Resend) 関連

| 変数名                       | 用途                                       | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所            |
| ---------------------------- | ------------------------------------------ | ----- | -------------- | ---------- | ---- | ---------- | ------------------- |
| `APP_BASE_URL`               | メール CTA 用の絶対 URL のベース。ローカル開発（`APP_ENV=development` かつ `APP_DISPLAY_ENV` が `preview` / `production` 以外）のみ未設定時に `http://localhost:5173` へフォールバック。Preview（`APP_DISPLAY_ENV=preview`）・Production・`APP_ENV` 未設定時は例外（fail-closed） | 任意  | ✅             | ✅         | ✅   | ❌         | Convex Dashboard    |
| `RESEND_API_KEY`             | Resend API 認証キー                        | ✅    | ✅             | ✅         | ✅   | ✅         | Convex Dashboard    |
| `RESEND_FROM_ADDRESS`        | 送信元 From アドレス（`Name <email@domain>`） | ✅ | ✅ | ✅ | ✅ | ❌ | Convex Dashboard |
| `RESEND_WEBHOOK_SECRET`      | Resend webhook 署名検証用シークレット      | ✅    | ✅             | ✅         | ✅   | ✅         | Convex Dashboard    |

> `RESEND_API_KEY` と `RESEND_WEBHOOK_SECRET` は Convex Action 内（サーバー側）でのみ使用する。フロントエンドには渡さない。
> `APP_ENV` が `production` 以外の場合、`RESEND_API_KEY` を使っても実メールは送信されず、モック応答（`providerMessageId` に `mock-` 接頭辞）が返る。Local / DEV / PREVIEW / CI では実メールを送らない。
> `RESEND_FROM_ADDRESS` に設定するドメインは Resend Dashboard で verified domain にする必要がある。
> `RESEND_WEBHOOK_SECRET` による署名検証は、Resend が送信する `svix-id` / `svix-timestamp` / `svix-signature` ヘッダを対象にする（`webhook-*` もフォールバックとして受理）。
> メール通知の宛先は `users.email` から解決する。`users.email` はログイン時の `upsertUser` が Clerk JWT の `email` claim から格納するため、JWT template の `email` claim が前提になる（Clerk 節を参照）。

> `OPENAI_API_KEY` は Convex Action 内（サーバー側）でのみ使用する。フロントエンドには渡さない。
> 通常のレシート解析は、ローカル・PR・Preview・CI で `RECEIPT_IMAGE_EXTRACTOR_MODE=mock` を使う。
> `real` mode は `APP_ENV=production` のときのみ許可する。
>
> **`APP_ENV` は全デプロイで必須**。許可値は `development` / `production` の完全一致のみ（`prod` や `Production` は不正）。
> 未設定・不正値は production とも development とも見なさず fail-closed にする（黙って mock や開発専用の挙動に落ちない）。許可の条件は対象ごとに異なる:
>
> - **LINE 連携の mock mode と、リッチメニューの実 apply**: `APP_ENV=development` と明示された場合だけ許可する（allow-list）。`production` は拒否する。
> - **レシート画像抽出**: `APP_ENV` が `development` / `production` のどちらかに確定していることが前提で、その上で `RECEIPT_IMAGE_EXTRACTOR_MODE` に従う。`real` は `production` のみ。`mock` は、`RECEIPT_IMAGE_EXTRACTOR_MODE=mock` と**明示**されていれば `production` でも動く（既存の挙動）。この PR が除いたのは、`APP_ENV` や mode が未設定のときの「黙った mock フォールバック」であり、明示的な mock 指定の禁止ではない。
>
> | 対象 | `APP_ENV` 未設定・不正値のとき |
> | --- | --- |
> | レシート画像抽出（`RECEIPT_IMAGE_EXTRACTOR_MODE` 未設定の mock フォールバックを含む） | `APP_ENV が未設定、または不正な値です…` で拒否（mode に関わらず mock / real どちらも動かない） |
> | LINE 連携 mock mode（`LINE_INTEGRATION_MODE=mock`） | 拒否。`real` mode は従来どおり `APP_ENV` に依存しない |
> | LINE リッチメニュー実 apply（`pnpm run line:rich-menu -- --apply`） | 拒否（`--apply` は `APP_ENV=development` のときだけ。dry-run は影響なし） |
> | system admin の検索・グループ削除ジョブ一覧・環境ラベル解決 | `APP_DISPLAY_ENVが正しく設定されていません` で拒否（development 表示へフォールバックしない） |
> | E2E 用 HTTP / purge | 従来どおり `development` 以外は 503 / no-op |
>
> **system admin の環境ラベルについて**: `APP_ENV` は実行モード（`development` / `production`）の意味に限定し、表示用の環境名は `APP_DISPLAY_ENV`（`development` / `preview` / `production`）から解決する。PREVIEW / RC は実行モード上 `APP_ENV=development` で動くが、管理画面・通知では `APP_DISPLAY_ENV=preview` により preview と区別して表示する。bootstrap等の `expectedEnvironment` は操作対象との一致確認用で、`systemAdmins` テーブルに `environment` 列はない。管理者の環境分離はConvex deploymentのデータ境界で行う（`docs/system-admin-authorization.md`）。`APP_DISPLAY_ENV` 未設定・未知値は `development` へフォールバックせず、不明な環境として拒否する。`APP_ENV=preview` はどの機能でも不正値であり、設定する運用は想定しない。
>
> 各環境の設定元: Local は `pnpm run e2e:env-sync`（`APP_ENV`・`APP_DISPLAY_ENV` ともに `development`）、CI E2E は `scripts/start-ci-convex.mjs`（`APP_ENV`・`APP_DISPLAY_ENV` ともに `development`）、PREVIEW / PREVIEW RC は `preview-deploy.yml` / `production-release.yml`（`APP_ENV` は `development`、`APP_DISPLAY_ENV` は `preview`）、PROD は `production-release.yml`（ともに `production`）。`APP_DISPLAY_ENV` は Local では任意（未設定なら管理機能の環境ラベルは不明として拒否される）。
> `convex env set APP_ENV ...` / `convex env set APP_DISPLAY_ENV ...` を手動で行う環境（新規 Convex deployment など）は、機能を使う前に必ず設定する。

### AIレシートチャットの試作

AIレシートチャットの試作（#1992）はログイン後の「設定 → AIレシートチャットを試す」から開く。Vercel Preview ではブラウザ内でサンプルのレシートと会話を試せる。Vite の開発サーバーでは画像解析と自然文の処理が使える。開発用の Convex deployment で `APP_ENV`・`APP_DISPLAY_ENV` がともに `development` の場合、試作専用の `RECEIPT_CHAT_LAB_OPENAI_API_KEY` を使う。ローカル Convex を起動し、ローカルを選択中であることを確認してから `pnpm exec convex env set --deployment local RECEIPT_CHAT_LAB_OPENAI_API_KEY` で専用キーを設定する。架空のレシートを使用する。実AIモードでは画像・会話が OpenAI に送信される。画像の送信には、通常のレシート読み取りと同じ外部送信への同意（`users.receiptImageExternalApiConsentAcceptedAt`）が必要で、未同意なら送信前に拒否する。登録結果は試作画面を開いている間だけ保持される。

実AIを試す場合は、Vercel Preview の対象ブランチ（#1993 は `feat/1992-receipt-chat`）だけに `VITE_RECEIPT_CHAT_LAB_LIVE=true` を設定して再ビルドする。接続先はこのコードを反映した検証専用の Convex（`APP_ENV=development`、`APP_DISPLAY_ENV=preview`）を使用する。共有環境では他のクライアントからも同じ認証主体で呼び出せるため、ブランチ設定だけではアクセスを制限できない。

Convex 側だけに `RECEIPT_CHAT_LAB_ALLOWED_USER_ID`（認証済みの tokenIdentifier、users.userId と同じ値を1件）、`RECEIPT_CHAT_LAB_OPENAI_API_KEY`（試作専用）、`RECEIPT_CHAT_LAB_LIVE_ENABLED=true` を設定する。画像と会話の合計で初回送信から60秒ごとに最大10回（外部APIの失敗も含む）。receiptChatLabQuota は開始時刻と回数のみを1行保持する。検証後はまず Convex の有効化フラグを解除し、専用キーと利用者設定を外す。Vercel のフラグも解除して再ビルドする。

### E2E テストクリーンアップ関連

| 変数名               | 用途                                      | Local | CI  | Secret扱い | 設定場所                                              |
| -------------------- | ----------------------------------------- | ----- | --- | ---------- | ----------------------------------------------------- |
| `E2E_CLEANUP_SECRET` | E2E クリーンアップ API の認証シークレット | ✅    | ✅  | ✅         | .env.local / GitHub Actions Secret / Convex Dashboard |
| `E2E_CLERK_USER_ID`  | E2E操作を許可する固定テストユーザーの Clerk tokenIdentifier | ✅    | 生成 | ✅         | .env.local / Convex Dashboard |
| `E2E_SYSTEM_ADMIN_MEMBERSHIP_FIXTURE` | system admin のメンバーシップ E2E（`e2e/system-admin-membership.spec.ts`・`e2e/notifications.spec.ts`）を有効にする。`"true"` のみ有効 | 任意 | 認証付き matrix で `true` | ❌ | workflow（`e2e.yml`・`preview-deploy.yml`） |
| `E2E_SYSTEM_ADMIN_SEARCH_FIXTURE` | system admin の検索 E2E（`e2e/system-admin-search.spec.ts`）を有効にする。`"true"` のみ有効 | 任意 | 認証付き matrix で `true` | ❌ | workflow（`e2e.yml`・`preview-deploy.yml`） |
| `PLAYWRIGHT_BYPASS_SECRET` | Playwright が Vercel Protection Bypass を使うための変数。設定時に `e2e/global-setup.ts` から `scripts/lib/vercel-protection.ts` を呼び、対象ホストの bypass cookie を storageState に保存する。`playwright.config.ts` はそのファイルを参照する | 任意 | `production-release.yml` が渡す | ✅ | workflow のみ（GitHub Secret `VERCEL_AUTOMATION_BYPASS_SECRET` の値を渡す） |
| `E2E_GLOBAL_TIMEOUT_MS` | GitHub Actions 上の Playwright 実行全体のタイムアウト（ミリ秒、正の整数）。`GITHUB_ACTIONS=true` のときだけ `scripts/lib/e2e-ci-limits.ts` が参照し、ローカルでは無視する（正本は `docs/development-process.md`「PR CI E2Eの差分判定」） | 不要（無視） | `e2e.yml` の matrix から指定 | ❌ | workflow のみ（`.github/workflows/e2e.yml`） |
| `E2E_BASE_URL` | Playwright の接続先URL。設定すると `playwright.config.ts` は Vite dev サーバーを起動せずこのURLを対象にする（`E2E_ISOLATED=true` のときは無視）。`PLAYWRIGHT_BYPASS_SECRET` を使うときは必須（`e2e/global-setup.ts`） | 任意（通常は未設定） | `production-release.yml` のリリース候補 E2E が Vercel の URL を渡す。PR・`preview` では設定しない | ❌ | workflow / 実行時の shell / .env.local |
| `E2E_ISOLATED` | `"true"` のとき `playwright.config.ts` は `E2E_BASE_URL` を無視し、指定ポートの Vite を起動する。`scripts/start-ci-convex.mjs`（`pnpm run e2e:isolated`・CI）が子プロセスへ設定する | 設定しない（`e2e:isolated` が設定） | 同左 | ❌ | スクリプトが設定（`scripts/lib/ci-convex-env-boundary.mjs`） |
| `E2E_REPORT_FILE` | `scripts/check-e2e-skipped.mjs` が読む Playwright JSON report のパス。未設定なら `e2e-results/results.json`（`playwright.config.ts` の出力先） | 任意 | 未設定（既定値を使う） | ❌ | 実行時の shell |

Vercel の bypass cookie は Preview へのアクセスに使う。アプリの Clerk 認証には別途 Clerk Testing Token を使う。

Convex の E2E 専用 HTTP エンドポイント（`convex/http.ts` / `convex/e2eHttp/`）は常時登録される。各handlerは実行時に `APP_ENV=development`、`E2E_CLEANUP_SECRET` とヘッダ `X-E2E-Cleanup-Secret` を検証する。環境が許可外またはsecretが未設定なら503、不正なsecretなら401を返す。

固定ユーザーを対象とするseed・cleanup・認証確認APIは `E2E_CLERK_USER_ID` も必要とし、未設定なら503を返す。対象のユーザーIDは設定値と照合される。

**例外: `POST /e2e/purge-orphans` は固定ユーザーを検証せず、deployment全体を対象に物理削除する。** `E2E_CLERK_USER_ID` は不要で、共有環境でも固定テストユーザーだけに限定されない。対象はメンバーのいないグループとその関連データ、削除済みグループを参照する残存データ、参照先がない終端のグループ削除ジョブと通知先、終端状態のメールジョブ、処理済みWebhook記録、所属のない `e2e-seed|` ユーザー。メンバーのいるグループ、削除中グループ、進行中メールジョブ、通常ユーザーとsystem adminデータは対象外。操作前にdeploymentと対象範囲を確認する。

同じ掃除は24時間ごとの内部cronでも実行され、`APP_ENV=development` 以外では何もしない。HTTP経路と異なりcronはHTTP secretを使わない。ルートは環境変数変更時も登録されたままで、各handlerが実行時に境界を検証する。

GitHub Actionsでは、`preview-deploy.yml`、`e2e.yml`、`production-release.yml`が
`CLERK_SECRET_KEY`で`E2E_CLERK_USER_EMAIL`に対応するClerkユーザーを解決し、
publishable keyから得たissuerとユーザーIDを組み合わせて`E2E_CLERK_USER_ID`をジョブ内で生成する。
そのため、CIの固定IDを別のGitHub Secretとして手動同期しない。

| エンドポイント | 用途 | 固定ユーザー（`E2E_CLERK_USER_ID`）の検証 |
| --- | --- | --- |
| `POST /e2e/cleanup-auth-check` | E2E 認証経路の疎通確認。secret と `E2E_CLERK_USER_ID` の設定有無だけを確認し、データは変更しない | 設定の有無のみ（対象ユーザーは照合しない） |
| `POST /e2e/cleanup` | 固定テストユーザーのE2Eテストデータのクリーンアップ。`seededUserId` 指定時は `e2e-seed\|` ユーザーのメンバーシップ掃除だけを許可する | あり |
| `POST /e2e/purge-orphans` | deployment全体の孤児・終端運用データの物理削除 | なし |
| `POST /e2e/seed-system-admin-membership` | system admin のメンバーシップ E2E 用 fixture の作成（`e2e-system-admin-291-` 接頭辞のみ） | あり |
| `POST /e2e/cleanup-system-admin-membership` | 上記 fixture の削除（接頭辞単位） | あり |
| `POST /e2e/seed-system-admin-search` | system admin の検索 E2E 用 fixture の作成（`e2e-system-admin-504-` 接頭辞のみ） | あり |
| `POST /e2e/cleanup-system-admin-search` | 上記 fixture の削除（接頭辞単位） | あり |
| `POST /e2e/seed-ai-expense-draft` | `ready` 状態の AI 下書きと E2E カテゴリ2件の作成 | あり |
| `POST /e2e/seed-tax-review-draft` | 税レビュー用の `needs_review` 下書きの作成（`receiptCase` で税判定のケースを選ぶ） | あり |
| `POST /e2e/seed-mixed-tax-review-draft` | 税率8%と10%が混在する `needs_review` 下書きの作成 | あり |
| `POST /e2e/seed-tax-summary-conflict-draft` | 税サマリに不整合を含む `needs_review` 下書きの作成 | あり |
| `POST /e2e/seed-unallocated-tax-draft` | 税額を明細へ配分できていない `needs_review` 下書きの作成 | あり |
| `POST /e2e/seed-pending-group-invitation` | pending 招待のシード（`group-access` E2E 用） | あり |

### アプリ動作フラグ関連

| 変数名 | 用途 | Local | DEV/PR Preview | PREVIEW RC | PROD | Secret扱い | 設定場所 |
| ------------------------------ | --------------------------------------------------------------------- | ----- | -------------- | ---------- | ---- | ---------- | ---------------- |
| `VITE_APP_MAINTENANCE_MODE` | メンテナンスモード切替。`"true"` で全ページをメンテナンス表示に切替（`/privacy`・`/terms`・`/maintenance` は除外。`src/features/app-shell/lib/maintenanceMode.ts`） | 任意 | 任意 | 任意 | 任意 | ❌ | .env.local / Vercel Env |
| `VITE_APP_MAINTENANCE_PERIOD` | メンテナンス画面に表示する実施期間（計画メンテナンス用。未設定なら表示しない） | 任意 | 任意 | 任意 | 任意 | ❌ | .env.local / Vercel Env |
| `VITE_APP_MAINTENANCE_REASON` | メンテナンス画面に表示する実施理由（同上） | 任意 | 任意 | 任意 | 任意 | ❌ | .env.local / Vercel Env |
| `VITE_APP_MAINTENANCE_ETA` | メンテナンス画面に表示する復旧見込み（同上） | 任意 | 任意 | 任意 | 任意 | ❌ | .env.local / Vercel Env |
| `VITE_ENABLE_E2E_ROUTES` | 本番相当ビルドで `/__e2e__/*` ルートを有効化（`"1"` のみ有効。`src/routing/e2eRoutes.tsx`） | 不要（`import.meta.env.DEV` で常時有効） | ❌ | `production-release.yml` がビルド時に `=1` を export | ❌ | ❌ | workflow のみ（手動設定しない） |

`VITE_APP_MAINTENANCE_*` はビルド時にバンドルへ埋め込まれるため、変更は
再デプロイしてから反映される。Vercel Env を更新しただけでは配信中の画面は切り替わらない。

`VITE_ENABLE_E2E_ROUTES` は CI 専用の内部変数で、`.env.example` にはコメントのみ記載し
`.env.local` の設定対象にしない（リリース候補ビルドでだけ必要になるため）。

### 開発用スクリプト関連

| 変数名 | 用途 | Local | CI | Secret扱い | 設定場所 |
| --- | --- | --- | --- | --- | --- |
| `COVERAGE_MAX_WORKERS` | `pnpm test:coverage`（`scripts/run-coverage.mjs`）が起動する Vitest の worker 数。未設定なら `4` | 任意 | ❌（workflow・Vercel Env では設定しない） | ❌ | 実行時の shell（例 `COVERAGE_MAX_WORKERS=2 pnpm test:coverage`） |
| `KAKEIBO_E2E_ENV_CANONICAL` | `setup-worktree.mjs` / `sync-e2e-env.mjs` が正本 `.env.local` を参照するときのファイルパス。既存の `.env.local` が local deployment を選択している場合は正本を参照せず維持するため、`--copy-only` でも指定先の有無を検査せず正常終了する。正本を参照する場合だけ、指定先が存在しなければ失敗する（正本は `docs/development-process.md`「3. `.env.local` とローカル環境」） | 任意 | ❌ | ❌ | 実行時の shell（正本パスを明示上書きするときのみ） |
| `E2E_VITE_PORT` | `e2e:isolated` / `start-ci-convex.mjs` が使う Vite dev サーバーのポート番号。未設定時は `5173`（正本は `docs/development-process.md`「Functional E2E」） | 任意 | 任意（通常は既定値） | ❌ | 実行時の shell（並行実行時に別ポートを指定するとき） |
| `E2E_CONVEX_CLOUD_PORT` | `e2e:isolated` / `start-ci-convex.mjs` が使う Convex local API のポート番号。未設定時は `3210`（同上） | 任意 | 任意（通常は既定値） | ❌ | 実行時の shell（同上） |
| `E2E_CONVEX_SITE_PORT` | `e2e:isolated` / `start-ci-convex.mjs` が使う Convex local HTTP actions のポート番号。未設定時は `3211`（同上） | 任意 | 任意（通常は既定値） | ❌ | 実行時の shell（同上） |

`scripts/run-coverage.mjs`・`scripts/setup-worktree.mjs`・`scripts/sync-e2e-env.mjs`・`scripts/start-ci-convex.mjs`（`pnpm run e2e:isolated`）は dotenv で `.env.local` を読み込まず、各変数を `process.env` から直接読み取るため、`.env.local` に書いても反映されない。一方、`pnpm exec playwright test` を直接実行する場合は `playwright.config.ts` が `.env.local` を読み込んだ後に `resolveE2EPorts()` を呼ぶため、`.env.local` に記載された `E2E_VITE_PORT` 等のポート変数も `baseURL` や起動ポートに反映される。

## 環境ごとの設定方針

### Local開発環境

`.env.local` に以下の環境変数を設定する。このファイルは `.gitignore` 済みで、リポジトリには含めない。

```env
# Clerk認証 (Development instance)
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...

# E2Eテスト用 (Local専用)
E2E_CLERK_USER_EMAIL=codex+clerk_test@example.com
E2E_CLERK_USER_ID=https://your-clerk-frontend-api-url.clerk.accounts.dev|user_...
E2E_CLEANUP_SECRET=...

# Convex projectへの初期リンク。`pnpm run convex:dev` の実行後は
# local deployment用の値へ自動更新される。
CONVEX_DEPLOYMENT=dev:your-deployment
VITE_CONVEX_URL=https://your-deployment.convex.cloud
VITE_CONVEX_SITE_URL=https://your-deployment.convex.site
```

local deploymentの識別子とURLはConvex CLIが `.env.local` に生成するため、固定値をリポジトリへ記録しない。

E2E 認証は `@clerk/testing` の Testing Token + `email_code` 方式（`e2e/helpers/auth.ts` の `gotoAuthenticated`）。
`CLERK_SECRET_KEY` と `E2E_CLERK_USER_EMAIL` が必須。`CLERK_SECRET_KEY` は `e2e/global-setup.ts` の
`clerkSetup()` が Testing Token（`CLERK_TESTING_TOKEN`）を発行するために使う。サインイン自体は `clerk.signIn` の
`email_code` 方式で行い、`E2E_CLERK_USER_EMAIL` に `+clerk_test` を含むテスト用アドレスを指定すると、
Clerk のテスト用固定確認コード（`424242`）で照合してサインインする。また、GitHub Actions のような
データセンター IP のヘッドレス環境では、実デプロイ（非 localhost ドメイン）上のコールドな Clerk 初期化が
ボット検出に掛かり、`isLoaded` が立ち上がらずログイン画面が描画されないことがあるため、サインインを伴わない
未認証画面の検証でも `e2e/helpers/auth.ts` の `bypassClerkBotDetection` で Testing Token
（`setupClerkTestingToken`）を事前に登録する。Playwright は
`CLERK_PUBLISHABLE_KEY`（`VITE_` なし）も参照する（`playwright.config.ts` が
`VITE_CLERK_PUBLISHABLE_KEY` から設定）。

`CLERK_JWT_ISSUER_DOMAIN` と `CLERK_SECRET_KEY` は、通常のローカル開発ではlocal deploymentにCLIで別途設定が必要。
特にグループ招待は Convex Action から Clerk Backend API で invitation を作成し、
返されたURLをResendのメールで送るため、`CLERK_SECRET_KEY` が Convex 側に未設定だと
`groupInvitations:inviteMember` が失敗する。

```bash
pnpm exec convex env set CLERK_JWT_ISSUER_DOMAIN https://your-clerk-frontend-api-url.clerk.accounts.dev
pnpm exec convex env set CLERK_SECRET_KEY sk_test_...
```

### Vercel Preview / PREVIEW環境

PR単位の Preview は通常の開発確認に使う。`preview` branch は統合確認用の固定 PREVIEW とし、
`preview-deploy.yml` が固定 Convex staging deployment と Vercel Preview を更新する。

Vercel Preview Environment には次を設定する。

- `VITE_CLERK_PUBLISHABLE_KEY` — Clerk Development instance の公開鍵 (`pk_test_*`)

固定 Convex staging deployment は GitHub Environment `Preview` の `CONVEX_DEPLOY_KEY` で更新する。
`VITE_CONVEX_URL` は `convex deploy --cmd-url-env-var-name VITE_CONVEX_URL` により、
Vercel build 時に staging deployment の URL が渡される。

GitHub Environment `Preview` には次を設定する。

| 種類     | 名前                | 用途                                  |
| -------- | ------------------- | ------------------------------------- |
| Secret   | `VERCEL_TOKEN`      | Vercel CLI を GitHub Actions から実行する |
| Secret   | `CONVEX_DEPLOY_KEY` | 固定 Convex staging deployment を更新する |
| Variable | `VERCEL_ORG_ID`     | Vercel project の所属ID               |
| Variable | `VERCEL_PROJECT_ID` | Vercel project ID                     |
| Secret   | `E2E_CLEANUP_SECRET` | staging E2E API の認証シークレット      |

`CONVEX_DEPLOY_KEY` には、固定 staging deployment 用の deploy key を保存する。
`preview-deploy.yml` はこの key で staging functions / schema を反映する。

Convex staging deployment には次を設定する。

- `CLERK_JWT_ISSUER_DOMAIN`
- `CLERK_SECRET_KEY`
- `RECEIPT_IMAGE_EXTRACTOR_MODE=mock`
- `APP_ENV=development`
- `APP_DISPLAY_ENV=preview`

PREVIEW では Clerk Development instance を使う。Production instance や `pk_live_*` / `sk_live_*` は使わない。

### Vercel Production環境

PROD 環境には Production 用の値だけを設定する。DEV / PREVIEW の Clerk Development instance、Convex dev / staging deployment、`pk_test_*` / `sk_test_*` を流用しない。

Vercel DashboardのEnvironment Variablesに設定する。

**Environment Variables (非秘匿)**:

- `VITE_CLERK_PUBLISHABLE_KEY` — Clerk Production instanceの公開鍵 (`pk_live_*`)
- `VITE_CONVEX_URL` — ProductionのConvex URL

**Secrets (秘匿)**:

- `CLERK_SECRET_KEY` — Clerk Production instanceの秘密鍵 (`sk_live_*`)

**Convex Dashboardに設定**:

- `CLERK_JWT_ISSUER_DOMAIN` — Convex側の認証設定 (`npx convex env set CLERK_JWT_ISSUER_DOMAIN <value>`)
- `CLERK_SECRET_KEY` — Convex Action から Clerk Backend API を呼ぶための秘密鍵 (`pnpm exec convex env set CLERK_SECRET_KEY <value>`)

**GitHub Environment `production` に設定**:

- `CONVEX_DEPLOY_KEY` — ConvexのProduction deploy key。Vercel Production Environment へは通常保存しない。

### Clerk instanceの使い分け

| 環境       | Clerk instance       | キーの形式                |
| ---------- | -------------------- | ------------------------- |
| Local      | Development instance | `pk_test_*` / `sk_test_*` |
| DEV/Preview | Development instance | `pk_test_*` / `sk_test_*` |
| PREVIEW RC | Development instance | `pk_test_*` / `sk_test_*` |
| Production | Production instance  | `pk_live_*` / `sk_live_*` |

> Production環境には必ずProduction instanceのキーを使うこと。
> Development instanceのキー (`pk_test_*`) を本番環境に設定しない。

## Vercel ビルドとConvexデプロイの仕組み

**現在のビルド・デプロイ経路**

Vercelのビルドコマンドは **`pnpm run build`（`tsc -b && vite build`）** で、Vercel側のビルドからConvexへの関数デプロイは行わない。Convexへの反映は、ローカル開発のwatcher、CI専用local backend、またはGitHub ActionsのPreview / Production deployが担当する。

通常のローカル開発では `pnpm run dev` がlocal deploymentを選択し、Convex watcherとViteを起動する。Convexだけを起動する場合は `pnpm run convex:dev` を使う。
公開Webhook等の確認でcloud dev deploymentへ反映する場合だけ、ローカル開発者が
`pnpm run convex:dev:cloud --once` を明示的に実行する。PR CI E2Eのための事前反映は不要である。

**Vercel Preview / PREVIEW 環境の Convex 接続先**

通常の PR E2E は GitHub Actions の `pull_request` イベントで直接起動し、CI 内の Vite dev server からジョブ専用の匿名local backendを向く。`scripts/start-ci-convex.mjs` が関数反映・環境同期・終了処理を行い、共有cloud devには接続しない。
Vercel Preview Deployment の生成有無は、PR E2E の起動条件にしない。
`preview` branch の統合確認は、固定 Convex staging deployment を向く。
`preview-deploy.yml` は `convex deploy --cmd-url-env-var-name VITE_CONVEX_URL` で staging URL を Vercel build に渡す。

この構成の含意:

- Convex関数を追加・変更したPRでも、CIの使い捨てbackendへ当該コードが反映される。共有cloud devへの手動反映は不要である。
- PREVIEW は dev deployment ではなく固定 Convex staging deployment を使うため、DEVデータは共有しない。
- `VITE_CONVEX_SITE_URL`（Convex HTTP エンドポイント）は Local / DEV E2E で使う。
  PREVIEW では必要な smoke 内容に応じて、Convex staging deployment の site URL を使うか、
  cleanup不要の非破壊確認に絞る。

PREVIEW には `pnpm exec convex deploy --cmd-url-env-var-name VITE_CONVEX_URL` を使う。

Production には `production-release.yml` から `pnpm exec convex deploy --cmd-url-env-var-name VITE_CONVEX_URL --cmd 'pnpm exec vercel build --yes --prod --token "$VERCEL_TOKEN"'` を使う。これにより、Convex Production functions を先に反映し、その Production URL を Vercel Production build に渡す。

## GitHub Actionsでの扱い

PR単位のE2EではGitHub Actions内に使い捨てlocal backendを起動し、テスト対象コードをそこへ反映する。共有cloud devへの直接デプロイやローカル開発者による事前反映は行わない。固定PREVIEW・リリース候補・PRODのcloud deployment反映はそれぞれのworkflowが担当する。

### Production リリース時の生成変数

`production-release.yml` は preflight job で次の変数を生成し、Vercel Production ビルドに渡す。

| 変数名 | 値例 | 用途 | 生成箇所 |
| --- | --- | --- | --- |
| `APP_VERSION` | `2026.07.11-458` | ユーザー向けアプリバージョン | `TZ=Asia/Tokyo date +%Y.%m.%d-${GITHUB_RUN_NUMBER}` |
| `PUBLISHED_AT` | `2026-07-11` | Product Update の `publishedAt` | `TZ=Asia/Tokyo date +%Y-%m-%d` |
| `VITE_APP_VERSION` | `2026.07.11-458` | Vite ビルドで `<meta name="app-version">` と React ページに注入 | `APP_VERSION` と同値 |
| `RELEASE_NOTE` | `m15 PREVIEW URL確認済み` | GitHub Release のリリースノート本文 | `workflow_dispatch.inputs.release_note` または `main` push 時の定型文 |
| `BASE_REF` | `main` | 統合PR判定の補助情報 | `main` または `inputs.source_ref` |
| `SOURCE_REF` | `0b3a8bcf`（コミットSHA） | Product Update の収集範囲の末端・GitHub Release の target。詳細は `docs/production-release.md` を参照 | preflight job の env（`github.sha` または `inputs.source_ref`）を "Resolve release commit" でSHA解決した `source_sha` output |

これらは GitHub Actions 上で生成される。Vercel Dashboard には `VITE_APP_VERSION` を固定値として設定しない。

`preview` branch への push では、`preview-deploy.yml` が固定 Convex staging deployment を更新し、Vercel Preview へデプロイする。E2EはそのURLではなくCI内Viteを対象にし、staging Convexへ流すのは `@staging` だけにする。`@public` / `@smoke` の全件は同じworkflowの `local-e2e` job が匿名使い捨てbackendで実行する（詳細は `docs/development-process.md` の Functional E2E）。`local-e2e` は staging を使わないため、待機しない。staging を共有する `production-release.yml` のリリース候補E2Eが実行・待機している間は、`preview-deploy.yml` の `Wait for staging window` ジョブが待機してからデプロイする（直列化の詳細は `docs/production-release.md` の「固定 staging の同時使用制御」）。

PROD 反映では、`main` への push で `production-release.yml` が自動起動する。preflight の後にGitHub Environment `Preview` の固定stagingとVercel release candidateでsmoke E2Eを実行し、成功後に承認待ちなしで Convex Production、Vercel Production、PROD smoke checklist の順で実行する。手動リリースや forward-fix では、同じ workflow を `workflow_dispatch` で実行してよい。

### GitHub Actions Secretsに保存する項目

- `VERCEL_AUTOMATION_BYPASS_SECRET` — main／手動Production release candidate E2E用のVercel Protection Bypass for Automation
- `CLERK_PUBLISHABLE_KEY` — Clerk Dev instance の公開鍵
- `CLERK_SECRET_KEY` — Clerk Dev instance の秘密鍵
- `E2E_CLERK_USER_EMAIL` — E2E テストユーザーのメールアドレス
- `E2E_CLEANUP_SECRET` — 固定 staging deployment の E2E クリーンアップ API 認証シークレット（`preview-deploy.yml` / `production-release.yml` 用。引き続き必要）
- `E2E_CLERK_USER_ID` — CIでは設定不要。各workflowが`E2E_CLERK_USER_EMAIL`からジョブ内で生成する

### GitHub Environment `Preview` に保存する項目

- `VERCEL_TOKEN` — Vercel CLI 実行用 token
- `CONVEX_DEPLOY_KEY` — Convex Preview Deploy Key
- `VERCEL_ORG_ID` — GitHub Actions Variable として保存
- `VERCEL_PROJECT_ID` — GitHub Actions Variable として保存
- `VITE_CONVEX_SITE_URL` — 固定 staging deployment の HTTP URL を GitHub Actions Variable として保存

### GitHub Environment `production` に保存する項目

- `VERCEL_TOKEN` — Vercel CLI 実行用 token
- `CONVEX_DEPLOY_KEY` — Convex Production Deploy Key
- `VERCEL_ORG_ID` — GitHub Actions Variable として保存
- `VERCEL_PROJECT_ID` — GitHub Actions Variable として保存
- `PRODUCTION_SMOKE_URL` — 任意。custom domain など smoke 対象を固定したい場合に Variable として保存

Production 用の secret / variable は `production` environment にだけ置く。`Preview` environment、Repository secret、ローカル `.env.local` へコピーしない。

### 重要ルール

1. **Secrets限定**: 秘匿情報はGitHub Actions Secretsにのみ保存
2. **ログ出力禁止**: Secretsをログ、PRコメント、チャットに出力しない
3. **E2E用認証情報**: CIでは `CLERK_SECRET_KEY` / `E2E_CLERK_USER_EMAIL` をGitHub Actions Secretsから渡し、ログ・PRコメント・チャットへ出力しない（現行helperはTesting Token方式）
4. **公開情報**: `VITE_*` はVercel DashboardのEnvironment Variablesに設定

## Convex Dashboard設定

Convex Dashboard (Deployment Settings > Environment Variables) に以下を設定：

- `CLERK_JWT_ISSUER_DOMAIN` — Clerk Frontend API URL (`https://xxxx.clerk.accounts.dev`)
- `CLERK_SECRET_KEY` — Clerk Backend API 用の秘密鍵。グループ招待の invitation 作成で必要（招待メール本文はResendから送信）
- `E2E_CLEANUP_SECRET` — DEV / PREVIEW 専用のE2Eクリーンアップ API 認証シークレット。本番には設定しない
- `E2E_CLERK_USER_ID` — DEV / PREVIEW でE2E操作を許可する固定テストユーザー。本番には設定しない
- `RECEIPT_IMAGE_EXTRACTOR_MODE` — `mock`（Local / DEV / PREVIEW）/ `real`（PRODのみ）
- `APP_ENV` — **必須**。`development`（Local / DEV / PREVIEW）/ `production`（PROD）。未設定・不正値は mock / 開発専用機能が fail-closed で拒否される
- `APP_DISPLAY_ENV` — **DEV / PREVIEW RC / PROD で必須**。`development`（Local / DEV）/ `preview`（PREVIEW RC）/ `production`（PROD）。system admin の画面表示・`expectedEnvironment` 照合・管理通知payloadに使う
- `INVITATION_REDIRECT_ORIGINS` — 招待メールのリンク先として許可する origin（カンマ区切り・完全一致）。PROD は本番の公開 origin、staging は `https://preview.suzumemo.jp`。localhost / 127.0.0.1 を指定しても `APP_ENV=development` 以外では無視される（拒否される）
- `OPENAI_API_KEY` — OpenAI API 認証キー（production deployment のみ設定。dev deployment には設定しない）

Convex staging deployment では、`APP_ENV=development`、`APP_DISPLAY_ENV=preview`、
`RECEIPT_IMAGE_EXTRACTOR_MODE=mock` を使う。PREVIEW には `OPENAI_API_KEY` を設定しない。

CLI での設定例（実行前に `pnpm exec convex env list --deployment <exact-deployment-name>` 等で対象 deployment を確認し、本番では `--deployment <exact-production-deployment-name>` を明示して選択中の local / dev deployment へ誤って `production` を書き込まないようにする）:

```bash
# ローカル / dev deployment（mock mode）
pnpm exec convex env set --deployment <dev-or-local-deployment> RECEIPT_IMAGE_EXTRACTOR_MODE mock
pnpm exec convex env set --deployment <dev-or-local-deployment> APP_ENV development
pnpm exec convex env set --deployment <dev-or-local-deployment> APP_DISPLAY_ENV development
pnpm exec convex env set --deployment <dev-or-local-deployment> INVITATION_REDIRECT_ORIGINS https://preview.suzumemo.jp
pnpm exec convex env set --deployment <dev-or-local-deployment> E2E_CLERK_USER_ID 'https://your-clerk-frontend-api-url.clerk.accounts.dev|user_...'
pnpm exec convex env set --deployment <dev-or-local-deployment> E2E_CLEANUP_SECRET '...'

# production deployment（real mode）
pnpm exec convex env set --deployment <exact-production-deployment-name> RECEIPT_IMAGE_EXTRACTOR_MODE real
pnpm exec convex env set --deployment <exact-production-deployment-name> APP_ENV production
pnpm exec convex env set --deployment <exact-production-deployment-name> APP_DISPLAY_ENV production
pnpm exec convex env set --deployment <exact-production-deployment-name> INVITATION_REDIRECT_ORIGINS https://www.suzumemo.jp
pnpm exec convex env set --deployment <exact-production-deployment-name> OPENAI_API_KEY sk-...
# production には E2E_CLERK_USER_ID / E2E_CLEANUP_SECRET を設定しない
```

> `CLERK_JWT_ISSUER_DOMAIN` はJWT issuerのドメインであり、公開情報に近い値のため
> Secretsではなく通常のEnvironment Variableとして扱う。真のSecretは `CLERK_SECRET_KEY` のみ。

## QA Agentとの連携方針

> ここでの「渡さない」とは、QA Agentのチャット・コンテキストへの共有を禁止する意味です。
> GitHub Actions Secretsへの保存はこの制限に含まれません。

### 渡さないSecret情報

- `CLERK_SECRET_KEY`
- `VERCEL_AUTOMATION_BYPASS_SECRET`（E2E導入後も渡さない）
- `CONVEX_DEPLOY_KEY`
- `OPENAI_API_KEY`

### 渡しても良い公開情報

- `VITE_CLERK_PUBLISHABLE_KEY`
- `VITE_CONVEX_URL`

### E2E実行方針

- PR／`preview` のE2Eは `E2E_BASE_URL` を設定せず、GitHub Actions内のVite dev serverを使う
- Vercel Protection Bypassはmain／手動Production release candidate E2Eだけで使用する
  (`VERCEL_AUTOMATION_BYPASS_SECRET` はGitHub Actionsのみ)
- E2E実行フェーズでは、QA Agentはworkflow起動と結果確認のみ担当
- trace、HAR、スクリーンショットの保存期間は1〜3日に限定
- forkなど信頼できないPRではSecretを渡すE2Eを実行しない

## セキュリティ考慮事項

### 禁止事項

1. **Secretをコードに含めない**: `.env.local` はgitignore済み
2. **ログ出力禁止**: Secret情報をログ、コンソールに出力しない
3. **PRコメント禁止**: Secret情報をPRコメントやレビューに記載しない
4. **Artifact制限**: Secretを含む可能性のあるArtifactの保存期間を短くする

### 推奨事項

1. **定期ローテーション**: Secretは定期的に更新する
2. **最小権限**: 必要最小限の権限のみ付与する

## 運用設定

### Clerk Dashboard設定

- **Restricted mode**: 有効化 (公開範囲制限)
- **Allowlist**: 使用しない (envで管理しない)

### 招待の運用

- システム招待はClerk Dashboardではなく、管理者画面（`/admin/invitations`）から送る。グループ招待はグループオーナー画面から送る。どちらもClerkの `createInvitation` を `notify: false`・`expiresInDays: 7` で呼び、返った招待URLをResend（システム招待は `service_invitation`、グループ招待は `group_invitation`）のメールで送る。Clerk Dashboardからの招待も技術的には止められないが、メールはClerkの文面で送られ、一覧では「不明（Dashboard作成）」と表示される。
- 招待の状態（`pending` / `accepted` / `revoked` / `expired`）の正本はClerk。Convexに招待の台帳は持たない。ただし、管理者が取り消しを開始してからConvexの監査確定までの部分失敗を回復するため、`systemAdminInvitationOperations` に取り消し操作の開始/完了だけを記録する。これは招待状態の正本ではなく、Clerkが `revoked` のときに同じ操作IDで確定を再試行するための記録。招待URLを作り直す再送でも同じ操作を使い、新しい送信ジョブの確定と同じmutationで旧招待の取り消しを完了する。
- 同じ招待の送信ジョブは `invitationJobSequence` をコミット順に採番し、一覧の送信状況はこの sequence が最大のジョブから読む。sequence を持たない既存ジョブ同士だけ、保存順（`_creationTime`）で比べる。
- 招待を取り消したとき、送信開始前（`queued` / `retrying`）の送信ジョブは `suppressed` にして招待URLを消す。送信中（`processing`）のジョブは送信結果を上書きしないが、`cancelRequestedAt` を残して再試行を止め、招待URLは消す。システム招待では、この停止を取り消し操作の開始（Clerkへの取り消しより前）に行う。Clerkの取り消しやConvexの確定が失敗して招待が `pending` のまま残っても、その招待のメールは止まったままで、管理者は取り消しを再試行する。開始済みの取り消し操作がある招待では、既存の招待URLでの再送と初回送信の確定を拒否するため、止めたメールは送り直されない。Clerkが招待URLを返さない招待の再送は、旧招待を取り消して新しい招待（新しいURL）を作る別の経路で、開始済みの取り消し操作を引き継いで旧招待の取り消しを確定する。
- 招待メールの送信ジョブは、送信成功・送信失敗（終了）になった時点で、招待URLを含む本文（`html` / `text`）を保存せず、`payloadJson` からも招待URLを消す。`pending`・`retrying` の間は再試行のため `payloadJson` にURLが残る。Resend側に残るメール本文は、この仕組みの対象外。
- 管理者画面の通知設定で招待メール（`service_invitation` / `group_invitation`）を無効にすると、システム招待・グループ招待とも送信または再送を拒否する。取り消しはメールを送らないため拒否しない。
- 管理者画面から送る招待は、`CLERK_SECRET_KEY`（Convex側）と `INVITATION_REDIRECT_ORIGINS` の設定が必要。

### 注意事項

- Restricted modeはClerk Dashboardの運用設定として扱う
- invitation対象メールは `.env.local`、Vercel env、アプリコードに持たせない
- Allowlist用envは作らない方針とする

## 運用ルール

- 環境変数を追加・削除する際は `.env.example` も必ず更新する
- `.env.example` はすべての変数を含む（値はプレースホルダー）
- `VITE_*` でない変数をフロントエンドで参照しない
