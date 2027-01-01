# Agentの実行環境ごとの操作

Agentの実行環境（Agent CLI・端末操作ツール）の名前・コマンド・画面の文言は、このファイルにだけ書く。`AGENTS.md`・`skills/` には実行環境に依存しない仕組みだけを書く（`skills/skills.test.mjs` が検査する）。

仕組みの正本は次のとおりで、ここにはそれを各実行環境で行うための操作だけを置く。該当する操作をするときだけ読む。

- 委譲の受け渡し（依頼・報告ファイル、送り方、報告の受け取り、検証）: `skills/agent-handoff`
- 待ち方・セッションの分け方: `skills/delivery-loop`
- 編集前のpreflightとhook: `skills/workspace-preflight`

## 共通

- 委譲先は、初回も再開も `node scripts/run-worker.mjs --dir <handoffディレクトリ> -- <起動コマンド>` で包んで起動する。stdinを閉じ（閉じないと追加入力を待って止まることがある）、出力を `<dir>/log` に追記し、子プロセスのPIDを `<dir>/pid`、終了コードを `<dir>/exit` に書く。macOSでは子プロセスの終了までスリープを抑止する（`caffeinate -i -w <PID>`）。`run-worker.mjs` 自体は子プロセスが終わるまで戻らないので、背景実行するか、端末のタブの中で起動する。
- 起動を拒否された場合（完了済みの報告が残っている、または `exit` がなく前回のPIDが生存中）は記録が更新されない。前回の終了と `skills/agent-handoff` の退避手順を確認し、旧記録で今回の報告を判定しない。
- 報告は、起動した `run-worker.mjs` が標準エラーに出す `RUN_WORKER pid=<PID>` を確かめてから、`node scripts/wait-handoff-report.mjs --report <dir>/report.md --round <N> --pid <PID>` で待つ。背景で起動した直後は前回の `pid`・`exit` が残っていることがあるので、今回のPIDを渡して前回の記録と取り違えない（`pid` ファイルと違うPIDなら、前回の `exit`・`log` は出さない）。委譲先が報告を書かずに終わったときや、起動できなかったとき（`pid` が無く `exit` だけがある）は `WORKER_EXITED`（終了コード3）で知らせる。`run-worker.mjs` は、handoffディレクトリが起動時と違うもの（リンクへの差し替え等）になっていたら記録を書かず、`pid` が後の起動に替わっていたら `exit` を書かない。`log` を書けなくなったら `log-error` に理由を残す。
- 許可待ちを画面から判定するときは、`wait-handoff-report.mjs` の `--surface` にcmuxのterminalのid（`term_…` 等）を渡し、その実行環境の許可待ちの文言（下の各節）を `--approval-pattern` に渡す。画面は `cmux terminal <terminalのid> screen read` で読む。
- 編集前preflightのhookを置いているのはClaude Codeだけ（下の節）。Codex CLI・Devin CLIでは、編集前に `node scripts/check-task-worktree.mjs --require-clean` を自分で実行する。
- 止めるときはPIDを確かめてから `kill <PID>` し、`kill -0 <PID>` が失敗する（消えた）ことを確かめる。`pkill -f "<文字列>"` はshimを通した外側のshellにだけ一致し、本体が残って同じworktreeを編集し続けることがある。
- 背景で起動したdevサーバー（vite等）は、外側のshellを止めてもnodeが残ってポートを握り続ける。`lsof -iTCP:<port> -sTCP:LISTEN` でPIDを確かめて止める。
- Macがスリープすると（蓋を閉じる等）`caffeinate -i` でも止まり、E2Eや待機が壊れる。スリープは `pmset -g log` の `Entering Sleep` で確かめられる。
- zshでは `set -- $var` が単語分割されない。worktree名などをループで渡すときは関数の引数で渡す。

## Claude Code

- **編集前preflightのhook**: `.claude/settings.json` のPreToolUse hookが、Edit・Write・MultiEdit・NotebookEditのたびに `.claude/hooks/workspace-preflight.sh` を通して `node scripts/check-task-worktree.mjs --hook` を実行する。Claude Codeはexit 2だけで編集を止め、それ以外の非0では編集を続ける。入力を読めないときはexit 3（編集は止めない）で、hookの故障として報告する。hookは `node`、無ければ `mise exec -- node` で起動し、どちらも無いときや起動に失敗したとき（0・2・3以外の終了コード）はexit 2で止める（`mise install` で直す）。
- **skill一覧**: Claude Codeは `.claude/skills/` のskillだけを一覧に出す。`.claude/skills/<name>` は `skills/<name>` へのsymlinkで、正本は `skills/`。
- **待つ合図**: Bashの `run_in_background` で背景実行すると、終了時に完了通知が届く。条件を見張るときはMonitorを使い、期限が切れたら張り直す。
- **新しいセッション**: ユーザーが `/clear` してから依頼を送る（`skills/delivery-loop` の「セッションの分け方」の方式A）。Agentは自分のセッションを `/clear` できない。
- **補助Agent（サブエージェント）**: Agentツールで起動する。`model` で低コストのモデルを選べる。`run_in_background: true` なら終了時に完了通知が届くので、`wait-handoff-report.mjs` で待たなくてよい（完了の判定は報告ファイルで行う）。同じファイルシステムを共有するので、依頼・報告ファイルの形をそのまま使う。補助Agentは `report.md` への書き込みを拒まれ、報告を本文で返すことがある。そのときは依頼側が返った本文を `report.md` に写してから照合する。
- **ブラウザ**: Claude in Chromeの `javascript_tool` でページ上のJSを実行できる（`skills/delivery-loop/references/devin-review-flags.md`）。
- **indexion**: MCPに登録していないので、CLIを使う（`skills/impact-analysis`）。
- **クラウドセッションのGitHub**: セッションの中継がGitHub GraphQLを `HTTP 403: GitHub GraphQL is not available from Claude Code sessions` で拒否する。内部でGraphQLを使う `gh pr view`（`--json number` を除く）・`gh pr checks` も同じく拒否される。
  - `scripts/collect-pr-findings.mjs`・`scripts/check-merge-ready.mjs` は、この応答を受けるとRESTに切り替えて動く。
  - RESTにはreview threadの解決状態が無い。403の本文が `ccr/review_threads` を案内しているときだけ、RESTに切り替えたあとで `GET /repos/{owner}/{repo}/pulls/{n}/ccr/review_threads` を1回呼び、解決状態（`resolved`・`outdated`）を埋める。`pulls/{n}/comments` のthreadとは、返信元コメントの `id` が `comment_ids` に含まれる要素で対応づける。`ccr/review_threads` にだけある未解決の要素（`pulls/{n}/comments` の取得の後に追加されたthread）は、`ccr:<comment_idsの先頭>` のidの未解決threadとして足す（解決済みは足さない）。埋めたときは `collect-pr-findings` の出力に `threadStateSource: "ccr"` が付く。案内は、403を受けた `gh repo view`・`gh pr view`・`gh pr checks`・`gh api graphql` のどれの本文からでも拾い、`check-merge-ready --wait` の周回をまたいで引き継ぐ。実行環境の名前では分岐しない。
  - 案内が無い、`ccr/review_threads` が失敗する（404等）、応答の形が違う、対応する要素が無い、のどれかなら、そのthreadの解決状態は不明のまま。inline commentがあるPRでは `check-merge-ready` が `READY` にならない。threadの状態はGitHubで確かめる。`--api rest` で強制しても、案内を見ていなければ呼ばない。
  - `ccr/review_threads` はローカル（`api.github.com`）では404になる。`ccr/comments/{comment_id}/resolve` は使わない。
  - `scripts/promote-preview.mjs` は、どの環境でもREST（`gh api repos/...`）だけで動く。
  - `scripts/cleanup-worktrees.mjs` はRESTに切り替わらず、`KEEP: 未確認` を返す。
- **クラウドセッションでのローカルE2E**: `.env.local` が無くても `pnpm run e2e:isolated -- <spec>` を実行できる。
  - `scripts/start-ci-convex.mjs` は `.env.local` を読まず、`process.env` から値を取って匿名のlocal Convex backendを自分で起動する。仕組みの正本は同スクリプト冒頭コメントと `docs/environment-variables.md` の「Local開発環境」節の直前の段落。
  - 前提の環境変数（名前のみ）: `CLERK_SECRET_KEY`・`VITE_CLERK_PUBLISHABLE_KEY`・`E2E_CLERK_USER_EMAIL`・`E2E_CLERK_USER_ID`。
  - 事前確認は `node scripts/start-ci-convex.mjs --probe`（backendの起動と疎通だけを確かめる）。
  - 実行中に `*.ingest.sentry.io`・`api.convex.dev`・`img.clerk.com` への通信がセッションのnetwork設定で拒否されることがあるが、テスト結果には影響しなかった。
  - `.env.local` の有無だけで「ローカルE2Eを実行できない」と判断しない。
  - `pnpm run dev`（共有のcloud dev Convexへ接続する経路）で `.env.local` が要るかは未確認。`e2e:isolated` とは別に扱う。

## Codex CLI

- 起動: `node scripts/run-worker.mjs --dir <handoff> -- codex exec -s workspace-write -C <worktree> -o <handoff>/last.md "$(cat <handoff>/request.md)"`
- commitは依頼側で行う。sandboxから `.git/worktrees/<名前>/index.lock` を作れず（`Operation not permitted`）commitできないことがあり、「worktreeの外は編集しない」とcommitを両方頼むと、commitを外の編集とみなして `STATUS: BLOCKED` で止まる。依頼の完了地点には「commitしない・変更はworktreeに残す」と書く。
- 検証欄には、pre-pushと同じ範囲（`pnpm run verify:prepush`）を書く。ファイルを指定した `vitest run` だけだと、pre-pushの `vitest related` が拾う依存テストを落とす。
- `-s read-only` ではvitestが `node_modules/.vite-temp` に書けず起動しない。`workspace-write` でもPlaywrightのChromiumは起動しない。ブラウザでの確認は依頼側が行う。
- 再開: `node scripts/run-worker.mjs --dir <handoff> -- codex exec -s workspace-write -C <worktree> -o <handoff>/last.md resume <session-id> "<追加指示>"`。session idはlogに出ないことがあるので、`~/.codex/sessions/<日付>/rollout-*.jsonl` の1行目の `cwd` でworktreeと対応させる。
- 対話タブで再開するときは `codex resume <session-id> -s workspace-write -C <worktree>`。元のプロセスが残っていると開けないので、先に「共通」の手順で止める。
- indexionは `.codex/config.toml` のMCP経由でも使える。

## Devin CLI

- 起動: `node scripts/run-worker.mjs --dir <handoff> -- devin --config <worker-config.json> --permission-mode accept-edits --respect-workspace-trust false --prompt-file <handoff>/request.md -p`
- 許可待ちの画面の文言は `❭ Allow`。画面を見張るときは `wait-handoff-report.mjs` の `--surface` にcmuxのterminalのid（`term_…` 等）を渡し、`--approval-pattern "❭ Allow"` を付ける。
- `--permission-mode dangerous` は使わない。`~/.config/devin/config.json` を写したconfigの `permissions.allow` に必要なコマンドだけを入れて `--config` で渡す（push・`gh`・E2Eは入れない）。
- print mode（`-p`）では、許可外のコマンドを1回呼ぶと実行全体が止まる（`rejected a tool call that requires confirmation`。`rm`・`node -e`・`pnpm ls`・`date` で止まった例がある）。依頼の「使ってよいコマンド」に列挙する。
- Macがスリープすると、print modeは `Agent error: Connection error, send a message to continue retrying` を出して報告を書かずに終わる（exit 0）。`wait-handoff-report.mjs` は `WORKER_EXITED` で知らせる。作業ツリーの途中の変更は残るので、下の再開で続ける。
- 報告を書いたあともプロセスが終わらずに残ることがある。同じworktreeで次を起動する前に、「共通」の手順でPIDを確かめて止める。
- 再開: worktreeをcwdにして `devin list --format json` でsession idを取り、`node scripts/run-worker.mjs --dir <handoff> -- devin ... -r <session-id> -p "<追加指示>"`。
- 対話タブで `/new` するとbypassが外れて承認待ちになる。承認はユーザーの関所なので代わりに押さず、ユーザーに知らせる。
- indexionは `.devin/mcp_config.json` のMCP経由でも使える。

## cmux

- 先に `cmux skill show` で使い方を確かめる。
- 新しいworkspaceで起動: `cmux workspace create --name <名前> --cwd <worktree> --shell "<起動コマンド>"`
- 既存のpaneに新しいタブで起動: `cmux tab create terminal --cwd <worktree>`（paneを選ぶときは `--pane <pane>`）。起動コマンドは開いたterminalへ `cmux terminal <id> send --text "<起動コマンド>"` で送る。
- 委譲用に起動したタブへ送る（同じ依頼の差し戻し等）: `cmux terminal <id> send --text "<依頼ファイルのpath>を読んで…"`。`send --text` は入力してEnterまで押す。Enterの送り直しが要るかは2.0では未確認なので、送ったら画面を1回読み、入力欄に残っていればEnterを送り直す。
- 起動時の「作業場所を信頼するか」の確認を代わりに承認するとき（`skills/agent-handoff` の「送り方」の条件を満たすときだけ）: `cmux terminal <id> keys enter`。
- 画面を読む: `cmux terminal <id> screen read --lines <行数>`。
- 片付け: 委譲したプロセスが残っていないことを「共通」の手順で確かめてから `cmux workspace <id> close`。タブだけを閉じるときは `cmux tab <id> close`。
