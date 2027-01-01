# Agentの実行環境ごとの操作

Agentの実行環境（Agent CLI・端末操作ツール）の名前・コマンド・画面の文言は、このファイルにだけ書く。`AGENTS.md`・`skills/` には実行環境に依存しない仕組みだけを書く（`skills/skills.test.mjs` が検査する）。

仕組みの正本は次のとおりで、ここにはそれを各実行環境で行うための操作だけを置く。該当する操作をするときだけ読む。

- 委譲の受け渡し（依頼・報告ファイル、送り方、報告の受け取り、検証）: `skills/agent-handoff`
- 待ち方・セッションの分け方: `skills/delivery-loop`
- 編集前のpreflightとhook: `skills/workspace-preflight`

## 共通

- 委譲先は、初回も再開も `node scripts/run-worker.mjs --dir <handoffディレクトリ> -- <起動コマンド>` で包んで起動する。子プロセスが終わるまで戻らないので、背景実行するか、端末のタブの中で起動する。記録するファイルと起動を拒否する条件は同スクリプトの冒頭コメント。`log` を書けなくなったときは `log-error` に理由が残る。
- 起動を拒否されたら記録は更新されない。前回の終了と `skills/agent-handoff` の退避手順を確認し、旧記録で今回の報告を判定しない。
- 報告は、起動した `run-worker.mjs` が標準エラーに出す `RUN_WORKER pid=<PID>` を確かめてから、`node scripts/wait-handoff-report.mjs --report <dir>/report.md --round <N> --pid <PID>` で待つ。背景で起動した直後は前回の `pid`・`exit` が残っていることがあるので、今回のPIDを渡して前回の記録と取り違えない。
- 許可待ちを画面から判定するときは、`wait-handoff-report.mjs` の `--surface` にcmuxのterminalのid（`term_…` 等）を渡し、その実行環境の許可待ちの文言（下の各節）を `--approval-pattern` に渡す。画面は `cmux terminal <terminalのid> screen read` で読む。
- 編集前preflightのhookを置いているのはClaude Codeだけ（下の節）。Codex CLI・Devin CLIでは、編集前に `node scripts/check-task-worktree.mjs --require-clean` を自分で実行する。
- 止めるときはPIDを確かめてから `kill <PID>` し、`kill -0 <PID>` が失敗する（消えた）ことを確かめる。`pkill -f "<文字列>"` はshimを通した外側のshellにだけ一致し、本体が残って同じworktreeを編集し続けることがある。

## Claude Code

- **編集前preflightのhook**: `.claude/settings.json` のPreToolUse hookが、Edit・Write・MultiEdit・NotebookEditのたびに `.claude/hooks/workspace-preflight.sh` を通して `node scripts/check-task-worktree.mjs --hook` を実行する。Claude Codeはexit 2だけで編集を止め、それ以外の非0では編集を続ける。入力を読めないときはexit 3（編集は止めない）で、hookの故障として報告する。hookは `node`、無ければ `mise exec -- node` で起動し、どちらも無いときや起動に失敗したとき（0・2・3以外の終了コード）はexit 2で止める（`mise install` で直す）。
- **skill一覧**: Claude Codeは `.claude/skills/` のskillだけを一覧に出す。`.claude/skills/<name>` は `skills/<name>` へのsymlinkで、正本は `skills/`。
- **待つ合図**: Bashの `run_in_background` で背景実行すると、終了時に完了通知が届く。条件を見張るときはMonitorを使い、期限が切れたら張り直す。
- **新しいセッション**: ユーザーが `/clear` してから依頼を送る（`skills/delivery-loop` の「セッションの分け方」の方式A）。Agentは自分のセッションを `/clear` できない。
- **補助Agent（サブエージェント）**: Agentツールで起動する。`model` で低コストのモデルを選べる。`run_in_background: true` なら終了時に完了通知が届くので、`wait-handoff-report.mjs` で待たなくてよい（完了の判定は報告ファイルで行う）。同じファイルシステムを共有するので、依頼・報告ファイルの形をそのまま使う。補助Agentは `report.md` への書き込みを拒まれ、報告を本文で返すことがある。そのときは依頼側が返った本文を `report.md` に写してから照合する。
- **ブラウザ**: Claude in Chromeの `javascript_tool` でページ上のJSを実行できる（`skills/delivery-loop/references/devin-review-flags.md`）。
- **indexion**: MCPに登録していないので、CLIを使う（`skills/impact-analysis`）。
- **クラウドセッションのGitHub**: セッションの中継がGitHub GraphQLを `HTTP 403: GitHub GraphQL is not available from Claude Code sessions` で拒否する。内部でGraphQLを使う `gh pr view`（`--json number` を除く）・`gh pr checks` も同じく拒否される。
  - `scripts/collect-pr-findings.mjs`・`scripts/check-merge-ready.mjs` は自動でRESTに切り替わる（挙動は `check-merge-ready.mjs` の冒頭コメント）。threadの解決状態が不明で `READY` にならないときは、GitHubで確かめる。
  - `scripts/cleanup-worktrees.mjs` はRESTに切り替わらず、`KEEP: 未確認` を返す。
  - `ccr/comments/{comment_id}/resolve` は使わない。
- **クラウドセッションでのローカルE2E**: `.env.local` が無くても実行できる（`skills/local-dev-env`）。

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
- 許可待ちの画面の文言は `❭ Allow`（`--approval-pattern` に渡す。渡し方は「共通」）。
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
