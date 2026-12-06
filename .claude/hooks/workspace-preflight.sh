#!/bin/sh
# Claude Code PreToolUse hook: 編集前preflight（skills/workspace-preflight の「Agent runtimeのhook」）。
# Claude Codeはexit 2だけで編集を止め、それ以外の非0では編集を続ける。preflightを
# 起動できなかった場合（node・miseが無い、mise execの失敗等）に編集を通さないよう、
# preflightの返す 0（通す）・2（止める）・3（入力を読めない。止めない）以外は2にする。
script="$CLAUDE_PROJECT_DIR/scripts/check-task-worktree.mjs"
if command -v node >/dev/null 2>&1; then
  node "$script" --hook
elif command -v mise >/dev/null 2>&1; then
  (cd "$CLAUDE_PROJECT_DIR" && mise exec -- node "$script" --hook)
else
  echo "WORKSPACE_PREFLIGHT hook: node も mise も見つからないため編集を止めます。mise install を実行してください。" >&2
  exit 2
fi
code=$?
case "$code" in
  0 | 2 | 3) exit "$code" ;;
esac
echo "WORKSPACE_PREFLIGHT hook: preflightを起動できなかったため編集を止めます（exit $code）。" >&2
exit 2
