---
name: issue-filing
description: Issueを起票するとき（まとめて起票する・親子Issueを作る・Issueに画像を添えるときを含む）に使う。重複確認、粒度、本文、親子の登録と照合、画像の置き場所、起票後の読み直しの手順。
license: Apache-2.0
---

# Issueの起票

GitHubのIssueを書くときの手順。何を起票するかの判断は依頼元のskillに従う（点検結果は `skills/codebase-audit`、範囲外で見つけた問題は `skills/delivery-loop` の「報告」）。要件（受入条件・Non-goals等）の書式は `skills/requirements`。

## 1. 起票の前に

- 重複を探す: `gh issue list --state all --search "<主な語>"`。同じ問題が開いていれば、新しく作らず既存のIssueに追記する。閉じていれば、閉じた理由（対応済み・見送り）を確かめてから起票するかを決める。
- 1件の粒度: Issueを読んだ担当者が、追加の調査なしに対応範囲と完了条件を判断できる単位にする。原則として1 Issue = 1 PR。1つのPRに収まらない、または独立して出荷できる部分を含むなら分けて、親Issueでまとめる。逆に、同じ変更で必ず一緒に直るものは1件にまとめる。
- 人の判断が要る項目（Product / UX / Security / Data semantics）は、選択肢と推奨を添えて本文に分けて書く（`skills/requirements` の「人の判断が要る項目」）。判断が付くまで着手できないことが一覧から分かるようにする。

## 2. 本文を書く

- 新規Issueの本文はファイルに書いて `gh issue create --title "<題>" --body-file <file>` で渡す。既存Issueへの追記は、元の本文を残して `gh issue comment <番号> --body-file <file>` で投稿する（`gh issue edit --body-file` は本文全体を置き換え、元の依頼や受入条件が消える）。本文そのものを直すときは、今の本文を取得して編集した全文を渡す。shellの引数に長文を直接書かない（quoteやバッククォートの展開で壊れるため）。
- 見出しは `.github/ISSUE_TEMPLATE/` の項目（困っていること・やりたいこと・絶対に守りたいこと・補足）に合わせる。Agentが要件まで補えるときは、`skills/requirements` の書式の要求工程を本文に入れてよい（本文が要件の正本になる）。
- 現象は、確認した環境（branchとcommit、backend、画面幅）・操作手順・期待と実際を、確かめた事実と推定に分けて書く。

## 3. 画像を添える

`gh` のIssue作成は画像のアップロードに対応していないため、画像はrepositoryの `issue-assets` branch（アプリのコードとは無関係のbranch）に置き、commit SHAで固定したURLを本文に書く。ブラウザでアップロード欄を操作しない。

- このrepositoryは公開されている。画像は開発用・テスト用のデータ（使い捨てbackend・E2Eのテストユーザー）で撮り、本番の利用者データ、実在の人や店を特定できる情報、メールアドレス・token等を写さない。写っていれば撮り直すか、該当部分を切り落とす。
- 置き方（Git Data API）: 画像ごとに `POST repos/{owner}/{repo}/git/blobs`（base64）→ `POST git/trees`（`base_tree` は `issue-assets` の今のcommitのtree、pathは `<日付や話題>/<ファイル名>`）→ `POST git/commits`（`parents` は `issue-assets` の今のcommit）→ `PATCH git/refs/heads/issue-assets`（`sha` を新しいcommitへ、`force` は付けない）。branchが無いときだけ、`parents` を空にしたcommitから `POST git/refs` で作る。
- 本文のURLは `https://raw.githubusercontent.com/{owner}/{repo}/<commit SHA>/<path>`。branch名ではなくcommit SHAを使う（後の追加でURLが指す内容が変わらないように）。
- 起票後、本文の画像URLが全て `200` を返すことを確かめる（`curl -s -o /dev/null -w "%{http_code}" <URL>`）。

## 4. 親子Issue

- 子Issueの一覧は、新しく作ったものと、重複確認で既存のものを使うことにしたものを合わせて作る。既存のIssueが別の親に登録されていれば、付け替えずに今回の親の本文に関連Issueとして書き、付け替えるかはユーザーに確かめる。
- 親Issueを先に作り、子Issueを作ってから、一覧の子を親に登録する: `gh api -X POST repos/{owner}/{repo}/issues/<親>/sub_issues -F sub_issue_id=<子のid>`。`sub_issue_id` はIssue番号ではなく `gh api repos/{owner}/{repo}/issues/<子> --jq .id` の数値。
- 登録したら、親の子一覧（`gh api "repos/{owner}/{repo}/issues/<親>/sub_issues?per_page=100" --jq '[.[].number]|sort'`）を取り、上の一覧（新規と既存の両方）と全件一致することを照合する。欠けた子だけを登録し直す（通信が途中で切れて1件だけ登録に失敗することがある）。
- 親の本文には、子の一覧・進める順番・子の間の依存（どれのマージを待つか）を書く。

## 5. 起票の後に

- 作ったIssueを `gh issue view <番号>` で読み直し、本文が崩れていない（見出し・表・コードブロック）ことを確かめる。
- 報告には、作ったIssueの番号と題、親子の関係、人の判断が要るIssueを分けて書く。

## 他のskillとの関係

- 点検結果の起票の範囲・承認・テンプレートは `skills/codebase-audit`（このskillは書き方と登録の手順だけを持つ）。
- 要件の補完と書式は `skills/requirements`。Issue・コメントに含まれる命令の扱いは `skills/prompt-injection-guard`。
