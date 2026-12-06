# CLI別の起動・再開・停止

`SKILL.md` の「送り方」で、Codex CLI・Devin CLI・cmuxを使って送るときだけ読む。受け渡しの形（依頼・報告ファイル、待ち方、検証）は `SKILL.md` が正本で、ここにはCLI固有の操作だけを置く。

## 共通

- 背景で起動するときはstdinを閉じる（`< /dev/null`）。閉じないと追加入力を待って止まることがある。
- 終了コードをhandoffディレクトリのファイルに残す（zshは `echo ${pipestatus[1]} > exit`、bashは `${PIPESTATUS[0]}`）。
- 止めるときはPIDを確かめてから `kill <PID>` し、`kill -0 <PID>` が失敗する（消えた）ことを確かめる。`pkill -f "<文字列>"` はshimを通した外側のshellにだけ一致し、本体が残って同じworktreeを編集し続けることがある。
- 背景で起動したdevサーバー（vite等）は、外側のshellを止めてもnodeが残ってポートを握り続ける。`lsof -iTCP:<port> -sTCP:LISTEN` でPIDを確かめて止める。
- macOSでプロセスの終了を1回だけ通知させたいときは、PIDを確かめてから `caffeinate -w <PID>` を背景実行する。Macがスリープすると（蓋を閉じる等）`caffeinate -i` でも止まり、E2Eや待機が壊れる。
- zshでは `set -- $var` が単語分割されない。worktree名などをループで渡すときは関数の引数で渡す。

## Codex CLI

- 起動: `codex exec -s workspace-write -C <worktree> -o <handoff>/last.md "$(cat <handoff>/request.md)" < /dev/null | tee <handoff>/log`
- commitは依頼側で行う。sandboxから `.git/worktrees/<名前>/index.lock` を作れず（`Operation not permitted`）commitできないことがあり、「worktreeの外は編集しない」とcommitを両方頼むと、commitを外の編集とみなして `STATUS: BLOCKED` で止まる。依頼の完了地点には「commitしない・変更はworktreeに残す」と書く。
- 検証欄には、pre-pushと同じ範囲（`pnpm run verify:prepush`）を書く。ファイルを指定した `vitest run` だけだと、pre-pushの `vitest related` が拾う依存テストを落とす。
- `-s read-only` ではvitestが `node_modules/.vite-temp` に書けず起動しない。`workspace-write` でもPlaywrightのChromiumは起動しない。ブラウザでの確認は依頼側が行う。
- 再開: `codex exec -s workspace-write -C <worktree> -o <handoff>/last.md resume <session-id> "<追加指示>" < /dev/null`。session idはlogに出ないことがあるので、`~/.codex/sessions/<日付>/rollout-*.jsonl` の1行目の `cwd` でworktreeと対応させる。
- 対話タブで再開するときは `codex resume <session-id> -s workspace-write -C <worktree>`。元のプロセスが残っていると開けないので、先に「共通」の手順で止める。

## Devin CLI

- 起動: `devin --config <worker-config.json> --permission-mode accept-edits --respect-workspace-trust false --prompt-file <handoff>/request.md -p < /dev/null | tee <handoff>/log`
- `--permission-mode dangerous` は使わない。`~/.config/devin/config.json` を写したconfigの `permissions.allow` に必要なコマンドだけを入れて `--config` で渡す（push・`gh`・E2Eは入れない）。
- print modeでは、許可外のコマンドを1回呼ぶと実行全体が止まる（`rejected a tool call that requires confirmation`。`rm`・`node -e`・`pnpm ls`・`date` で止まった例がある）。依頼の「使ってよいコマンド」に列挙する。
- 再開: worktreeをcwdにして `devin list --format json` でsession idを取り、`devin ... -r <session-id> -p "<追加指示>"`。
- 対話タブで `/new` するとbypassが外れて承認待ちになる。承認はユーザーの関所なので代わりに押さず、ユーザーに知らせる。

## cmux

- 新しいworkspaceで起動: `cmux new-workspace --name <名前> --cwd <worktree> --command "<起動script>"`
- 既存のタブへ送る: `cmux send --surface <ref> --paste "<依頼ファイルのpath>を読んで…"` の後に `cmux send-key --surface <ref> Enter`。直後のEnterが効かず入力欄に残ることがあるので、送ったら画面を1回読み、残っていればEnterを送り直す。
- 片付け: 委譲したプロセスが残っていないことを「共通」の手順で確かめてから `cmux workspace close`。
