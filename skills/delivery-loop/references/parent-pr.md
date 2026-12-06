# 親PR方式の手順

`SKILL.md` の「PRの分け方」で親PR方式を選んだときの手順。

1. 分割決定時に `origin/preview` から親branchを作りpush。親PR（base `preview`）は、全ての子を親へ統合してゲートを通した後に、Readyで1回だけ作り、更新履歴を書く（Draftにしない理由は `SKILL.md` の「PRの分け方」）。
2. 子branchは親から作り、子PRのbaseは親。子のCI・E2Eは走らないためローカルゲート、CIは親PR。
3. 子の統合は `merged` と別。`merge_ready` でもゲート通過後にmerge commitで親へ入れてよい（子PRをマージ、または `git merge --no-ff` 後に親branchをpush）。
4. 途中で見つけた挙動変更は親に積まず個別PR（`skills/codebase-audit` と同じ基準）。

