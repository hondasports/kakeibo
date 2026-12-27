# レシートレビュー助手 Lab

このディレクトリの Playwright は Lab 専用や。root の Playwright suite、`.env.local`、通常の Convex deployment は読み書きせず、専用の anonymous local Convex と loopback Vite にだけ接続する。

## 起動と停止

前提は repository root と Lab package の依存関係をそれぞれセットアップ済みであること。起動 script は repository root の Vite binary を使うため、root の `pnpm install` も必要や。Lab の dependency と lockfile は root から分離して install する:

```bash
pnpm --dir labs/receipt-review-assistant install --ignore-workspace --ignore-scripts
```

Lab は既定で Convex API `127.0.0.1:3220`、Convex HTTP `127.0.0.1:3221`、Vite `127.0.0.1:5180` を使う。各ポートは `LAB_CONVEX_API_PORT`、`LAB_CONVEX_SITE_PORT`、`LAB_VITE_PORT` で変更できる。通常の E2E が使うポートへ重ねないこと。

別 terminal で起動する場合:

```bash
pnpm --dir labs/receipt-review-assistant run dev
```

Lab 専用の型確認と unit / integration test:

```bash
pnpm --dir labs/receipt-review-assistant run typecheck
pnpm --dir labs/receipt-review-assistant run test
```

Playwright は config のある Lab directory で専用 server を起動する。repository root から実行する:

```bash
pnpm exec playwright test --config labs/receipt-review-assistant/playwright.config.ts
```

停止は `dev` terminal で `Ctrl-C`。起動 script は Lab 専用 Convex の model を毎回 `RECEIPT_ASSISTANT_LAB_MODEL=stub` に設定し、Vite には `VITE_RECEIPT_ASSISTANT_LAB_ENABLED=true` と `VITE_RECEIPT_REVIEW_LAB_MODE=stub`、Lab 専用 Convex URL を渡す。generic `OPENAI_API_KEY` は child process に渡さず、root の `.env.local` や通常環境の設定も参照・変更せえへん。

コードには `RECEIPT_ASSISTANT_LAB_MODEL=openai` と `RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY` を使う任意の OpenAI branch（画像解析＋対話）があるが、通常の `dev` runtime は stub を強制し、過去に保存された専用キーも起動時に除去する。実モデルで架空・テスト用レシート画像を読み込んで確認したい場合は、費用や予算ガードを確認した専用キーを明示して `dev:live` で起動する（root の `OPENAI_API_KEY` や `.env.local` は参照せえへん）:

```bash
RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY=<専用キー> pnpm --dir labs/receipt-review-assistant run dev:live
```

Playwright config は `LAB_E2E_BASE_URL` に loopback URL だけを許可する。Lab 起動ガードが専用 anonymous local deployment を検証できない場合、cloud /通常 dev へ切り替えず失敗させる。スタブ設定では外部通信を使わず、実モデル用 API key を読み込まない。

## P9: 結合・スマホ・隔離確認

この suite は Lab の架空レシート fixture のユーザー経路を mobile Chromium で確認する。mobile spec はフォームと質問が表示され、入力へフォーカスしたまま回答を送り、会話変更が完了すること、履歴表示とパネル最小化ができること、横 overflow が無いことを確認する。registration spec は最新下書き、支払額・店名の手入力、複数カテゴリの本人確認を経て登録可能状態を表示し、`登録して` が確認表示だけを出し、本人の最終ボタン操作で Lab 内の疑似登録が完了することを確認する。isolation spec は同じ fixture / 質問 / 回答の流れを通し、HTTP と Convex WebSocket の通信先が Lab loopback port に限られることを確認する。IME や実機キーボードの挙動は Playwright で保証せず、実機確認結果を記録する。

隔離 spec は Lab Vite と Lab Convex の loopback origin / port だけを許可し、ページで開始したリクエストが外部ホストへ出ないことを検査する。これは独立 deployment の存在や通常 deployment の不変性を単独では証明しない。

D3 の通常環境との比較は、使い捨て fixture で次の手順を実施して記録する:

1. 通常ローカル環境と Lab を別々に起動し、それぞれの API origin / deployment identity を記録する。どちらも loopback の専用先と確認できるまで fixture を作らない。
2. 通常側のテスト用 group / user / receipt / image / queue / usage count を読み取り専用で snapshot する。Lab 側に架空の1枚だけを投入し、レビュー、疑似登録、ページ reload を行う。
3. 通常側の同じ対象を再読込し、全項目が前後一致すること、通知・メール・webhook・既存 job が0件であることを確認する。
4. deployment identity、before/after snapshot、実行日時、commit、コマンド、件数を記録する。実データや secret をログ・artifactへ含めない。

通常側の snapshot/副作用カウンターを安全に読む手段が揃っていない場合、D3 は未検証として報告し、成功扱いにせえへん。

## P10: UX / 利用量比較プロトコル

比較対象は同じ架空レシートと同じ目標状態を使った #1992 の参考フローと Lab の会話フロー。#1992 の記録に存在しない値は retrospective に埋めず「未計測」とする。各条件を最低5回、同じ端末・viewport・入力内容で行い、順序を交互にして偏りを抑える。

各試行で開始から登録可能状態までを計測し、次を記録する:

| 指標 | 定義 |
| --- | --- |
| 完了率 | 目標状態まで到達した試行 / 全試行 |
| 所要時間 | fixture を開いてから登録可能状態までの秒数 |
| 手数 | 直接編集・チャット送信・確認操作の合計。自動遷移は含めない |
| 再質問数 | 同じ未解決論点を再質問した回数 |
| LLM 呼び出し数 | 試行に対応する provider 呼び出し数。stub と live は別々に集計 |
| エラー | conflict、invalid、timeout、手動回復の件数 |

サマリーには各条件の試行数、中央値、範囲、エラー件数を記載し、実測値と解釈を分ける。live model を使う場合は架空データ、専用 key、回数上限・予算ガードが確認済みの専用環境だけで行い、provider の費用は別途明記する。

| 条件 | n | 完了率 | 時間中央値 (s) | 手数中央値 | 再質問中央値 | LLM 呼び出し中央値 | エラー |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #1992 reference | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 |
| Lab, stub | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 | 0 | 未計測 |
| Lab, live (optional) | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 | 未計測 |

## 検証記録

基準は clean baseline `2926a31d`。実測済みの隔離・回帰確認:

| 条件 | 実施 | 結果 |
| --- | --- | --- |
| P1 local persistence | `node scripts/start-receipt-review-lab.mjs --verify-persistence` | Lab 専用 anonymous Convex にdeployし、synthetic marker `receipt-review-lab-runtime-v1` を停止・再起動後に読み戻せた |
| P9 mobile Lab E2E | `pnpm exec playwright test --config labs/receipt-review-assistant/playwright.config.ts` | 3 specs passed、mobile Chromium、4.8s |
| D1 existing receipt flow | `pnpm run e2e:isolated -- e2e/receipt-form.spec.ts` | 19/19 passed |
| D3 ordinary local isolation | dedicated isolated backend + Lab registration E2E | 通常local環境の7対象領域を前後比較して全件一致。Lab内の疑似登録E2Eもpass |
| D5 removal safety | clean baseline を `.tmp/d5-2926a31d` に `git archive` し、offline frozen install 後に `pnpm run build` と `pnpm run test:agent -- src/features/receipt-review lib/domain/aiExpenseDrafts` | build passed、targeted regression 763 passed |
| Lab typecheck / integration | `pnpm --dir labs/receipt-review-assistant run typecheck` / `run test` | typecheck passed、4 files / 28 tests passed |

実機IME・キーボード操作は未検証。OpenAI live modelは実行しておらず、API接続・応答品質・費用は未検証。#1992 referenceとの定量比較は未計測で、P10 tableの「未計測」は結果を計測後にだけ更新する。

### #1992 reference との比較範囲

参考コードは `origin/feat/1992-receipt-chat` at `f8298f42dbde4d4f012e3f01544c476b7c594533`。コード上、#1992 は画像を OpenAI Responses API に送り抽出し、会話ごとにも OpenAI Responses API から `update` / `clarify` / `review` の JSON を取得する。API key と画像送信同意が必要や。今回の Lab は専用 local Convex の fixture と固定 stub を標準にし、モデル応答は編集 proposal を返す Agent Tool 経路に通す。

この参照調査では #1992 と Lab の登録完了までの時間、手数、再質問、provider 呼び出しを実測していない。固定 stub の結果を live OpenAI の応答速度・品質・費用と同等として扱わない。P10 table の「未計測」はこの差を埋める測定後にだけ更新する。
