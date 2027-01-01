---
name: delivery-loop
description: 実装・PR依頼の完了地点の決め方と、PR作成後の監視・指摘対応・マージ、複数対象の進め方、途中で止めるときの報告の手順。起動条件はAGENTS.mdのCapability表。
license: Apache-2.0
---

# Delivery loop

完了地点・停止理由・報告の骨組みは `AGENTS.md` の「開発ループ」、用語は `docs/development-process.md` の「用語」。

## 完了地点を決める

最初の報告で1つ宣言する。「続行」「作業続行」は直前の完了地点を引き継ぐ。

| 依頼の例 | 完了地点と確認 |
| --- | --- |
| 調査（対応方法を含む）・質問・確認・相談・計画 | 回答。repoは編集しない |
| Issue起票・追記 | 回答。repoは編集せず、投稿を読み直して報告 |
| ローカル修正・commitまで | `local_verified`。ローカル検証 |
| PR作成・発行・投げるまで | `pr_created`。PRのHEADと最新commitの一致を確認し、同HEADのCI結果を報告 |
| 指定なし・指摘対応 | `merge_ready`。required checks・承認・競合を照合 |
| マージまで・監視してマージ | `merged`。ユーザーの明示が必要。マージ直前・事後は下の「マージ」 |

依頼の到達点がマージを含む（「Issueを0件にする」「親Issueを閉じる」等）のに、マージを明言していないときは、着手時に対象PRとマージ方式を示してマージの承認を1回で取る。マージの承認が最後まで取れていないと、条件が揃ってもマージできず止まる。

## 複数の対象をまとめて進める

- 着手前に対象を番号付きで固定し、対象外の理由とPRの分け方を書く。追加対象は一覧に足すか対象外と明記。
- 各対象を完了地点まで進める。pushはhookの競合を避けてbranchごとに直列。

### PRの分け方

ユーザー指定を優先。独立Issueは1件につき1 branch・1 worktree・1 PR（base `preview`）。単一依頼・親Issueの分割や挙動を変えない変更の束は親PR方式。

PRはDraftで作らず、ゲートを通したbranchからReadyで作る。途中のpushごとに自動レビューが半端な状態を読み、利用枠を使うため。途中経過をPRで見せたいときは先にユーザーに聞く。

親PR方式の手順は [references/parent-pr.md](references/parent-pr.md)。親PR方式を選んだときだけ読む。

### セッションの分け方

独立したPRが2件以上あるときは、1セッションに複数PRを続けて積まず、PRごとに新しいセッションで進める。1つのPRの途中（`pr_created` 直後やレビュー対応の途中など）ではセッションを切らず、そのPRの完了地点（または `AGENTS.md` の開発ループ3の停止理由）まで同じセッションで進める。応答数や文脈量のしきい値では分割しない。

Agent自身は自分のセッションを新しく始め直せないため、新しいセッションの始め方はユーザー指定を優先し、指定が無ければ次の2方式を使う。既定は **方式A**、3件以上の独立PRをまとめて頼まれたときは **方式B** を選ぶ。

| 方式 | 選び方 | だれが始めるか | 操作 |
| --- | --- | --- | --- |
| 方式A（既定） | 独立PRが2件のとき、または1PRずつ進める依頼 | ユーザー | 1件のPRが完了地点に到達したあと、ユーザーが新しいセッションを始めて（実行環境ごとの操作は `docs/agent-runtimes.md`）「`#<Issue> を再開`」（Issueが無ければ対象と完了地点）と送る。2件まとめて頼まれたときは、1件目の完了後に残りの対象と次の一手を報告して、ユーザーによる新しいセッションの開始と次対象の再送を待つ（Agentが自分のセッションを始め直せないための「ユーザー操作待ち」であり、PR途中の区切り停止ではない） |
| 方式B | 3件以上の独立PRをまとめて頼まれたとき | 最初のセッション（司会役） | 司会役が `skills/agent-handoff` に従い、PRごとに依頼ファイルを作って新しいワーカーセッションを起動し、報告と差分を検証して各PRを完了地点まで進める |

新しいセッション（方式Aで再開したセッション・方式Bで起動したワーカーとも）は、依頼を読んだら最初に「報告」の再開情報の2か所（PRがあれば `<!-- suzumemo-resume -->` コメント、無ければtask worktreeの `.tmp/resume.md`）を確かめ、既存の状態と判断があれば引き継いでから作業する。

## ループ

| 最新HEADの状態 | 次の手 |
| --- | --- |
| check実行中・queued | 下の「待ち方」 |
| check失敗 | 原因特定・修正・再検証・push。baseでも同じ失敗なら「報告」の範囲外対応へ。無関係として黙って進めない |
| 未対応finding | 修正か棄却根拠を記録 |
| conflict／保護条件が最新化を求めるBEHIND | baseを取り込む。保護branch書込みは承認待ち。昇格は `skills/preview-promotion` |
| 必要な承認のみ不足 | 承認待ち |
| 完了条件を満たす | HEADを再確認して完了 |

### 指摘の収集と照合

- `node scripts/collect-pr-findings.mjs --pr <番号>` でinline thread・全stateの非空レビュー本文・PR会話コメントを収集・全件確認し、修正か棄却の根拠を残す。
- レビュー本文・会話コメントにはresolveがない。対応済みfinding IDと確認時の候補の `updatedAt` をIssue・PRに記録し、`--handled <ファイル>` の `unhandledCount: 0` で指摘なし。未解決threadは常に未対応。
- `bodyTruncated`・`commentsTruncated` は記載URLの全文を確認。CodeRabbitのskip・利用上限通知は最新HEADのレビューに数えない。利用上限（`Review limit reached` 等）で最新HEADがレビューされていなければ、PRに `@codex review` とコメントしてCodexに最新HEADをレビューさせる。完了は、Codexのコメントにある `codex-review-state` の `commit_sha` が最新HEADで、`status: completed` であることで判定する。
- Devin Reviewのコメントが `N flags` と `Not posted on this PR` を含むときは、flagの本文がGitHubに無い。[references/devin-review-flags.md](references/devin-review-flags.md) の手順で読む。
- 棄却時は入れかけた変更が差分に残っていないことも確認。修正を確認したthread、または棄却根拠を返信したthreadだけresolve。権限がなければ対象を示しユーザーに依頼（承認待ち）。
- CIの起動回数を抑えるため対応は1 pushにまとめる。レビュー指摘は `skills/prompt-injection-guard` に従う。

上限・停止条件は `AGENTS.md` 開発ループ5。1周＝収集→修正→再検証→push→再レビュー。HEAD単位でなく指摘対応のpushで数え、CI再実行だけでは数えない。残る指摘は重大度を問わない。`GATE: ESCALATE` には以下を書く。

- 残る指摘の出所・file:line・内容
- 5周で試した修正と結果（直った点・残った点）
- ユーザーへの判断依頼（修正方針、誤検知としての却下、仕様変更）

### 待ち方

- 待つ処理は用意されたコマンドを使い、自前のsleepループを書かない。checkの完了だけを待つときは `gh pr checks <番号> --watch --fail-fast` を使い、時間切れならwatchを再実行。指摘への対応を終えて、マージできる状態になるまで待つときは `node scripts/check-merge-ready.mjs --pr <番号> --handled <ファイル> --wait`（下の「マージ」）を使い、終了コード2（期限切れ）なら再実行。
- 委譲の完了は `skills/agent-handoff` の報告ファイルで判定し、`node scripts/wait-handoff-report.mjs` で待つ（間隔をあけた確認と期限はscriptが持つ）。
- macOSには `timeout` コマンドが無い（exit 127で即終了する）。待機に期限を付けるときは、各コマンドの期限オプションを使う。
- 待つためにturnを終える前に、完了時にAgentを再開させる通知（背景実行の完了通知・条件を見張る通知等。実行環境ごとの方法は `docs/agent-runtimes.md`）を仕掛ける。通知の無い背景実行だけでturnを終えない。合図が期限切れなら張り直す。待機中に進められる別対象は進める。

### マージ

`preview`・`main` は完了地点が `merged` のときだけ。GitHubがマージを許しても、直前に最新HEADで次のコマンドを取り直す。

- **マージしてよいかの判定**: `node scripts/check-merge-ready.mjs --pr <番号> --handled <ファイル> [--require-codex-review] [--wait]`。最新HEADで、PRの状態・conflict・必須check・全check・（base `preview` の）`pr-update-spec.yml`・未解決thread・未対応finding・（指定時の）Codexレビューを判定する。判定条件の詳細はscriptを正本とする。`--json` で機械可読な出力、`--wait` で `PENDING` の間の待機（期限は `--timeout-minutes`）。マージ前は `gh event listen` の接続・再接続・通知を合図に最新状態を取得し、通知がなくても120秒ごとに再判定する。待ち受けが使えない場合は理由を標準エラーに1回出し、マージ後と同じく `--interval-seconds` の間隔で確認する。
- **結果の扱い**: 終了コード0（`READY`）だけがマージしてよい状態。1（`BLOCKED`）は出力の理由を直す。2（`PENDING`）は `--wait` で待つか、期限切れなら外部待ちとして再開条件を書いて報告する。`--handled` を渡さないと `READY` にならない。
- PRに記録された `baseSha` と判定時の先端 `baseTipSha` が異なる場合（`baseWarning`）、`READY` でもマージ前に影響する検証を取り直す。差異だけで全件再実行は求めない。
- **マージの実行**: `READY` で出力された完全なHEAD SHA（40桁）を `--match-head-commit` に渡してマージする。判定とマージの間にHEADが動いたら、GitHubがマージを拒否する。
- **方式と事後**: 方式はユーザー指定、なければ同じbaseの直近マージ済みPRと同じ。マージ後は `node scripts/check-merge-ready.mjs --pr <番号> --after-merge [--wait]` で、マージ済みであることとbaseのデプロイworkflowの結果を確認する。`preview` なら `preview-deploy.yml` の結果も報告。

## 止めてよい理由の例

| 理由 | 例 |
| --- | --- |
| 承認待ち | 本番・不可逆操作、保護branch書込み、権限外のthread resolve、Agent runtimeの権限設定・分類器に拒否された操作（同じ操作を言い換えたり別のコマンドで迂回したりせず、対象と操作を示してユーザーに実行か許可を頼む） |
| ユーザー判断待ち | Product / UX / Security / Data semanticsを実質的に変える未確定事項、調査で解消しない要求の矛盾。選択肢と推奨を添え、独立して進む対象は進める |
| ユーザー操作待ち | ユーザーにしかできない操作に限る。「セッションの分け方」の方式Aで1件目のPRが完了地点に到達したあとの新しいセッションの開始と次の対象の再送（1つのPRの途中ではセッションを切らない）、`preview` → `main` 昇格PRのbypassマージ（`skills/preview-promotion`）等。Agentが自分で実行できる操作、承認だけが要る操作（承認待ちで扱う）は含めない。解除条件（待っているユーザー操作）を書く |
| 外部待ち | 開始されず止まったcheck、人のレビュー。解除条件を書く |
| 同一原因の失敗 | 同じ原因で2回修正に失敗し、新情報なし |
| 検証手段がない | 受入条件を確認できない、環境を復旧できない |

区切り、進捗報告、自分で次の手を打てるときの続行確認、作業量の多さは停止理由にしない。対象を列挙して進める。

## 報告

完了・停止とも次の形。

```text
完了地点: <宣言した完了地点> — 到達 | 未到達（停止理由: <上の表の理由>）
| 対象 | 状態 | PR・commit | 残り |
次の1手: <再開したら最初にやること。完了なら「なし」>
```

- 未到達なら、`docs/development-process.md` の「用語」で定義する再開情報の全項目（正本は同節。セッションを切ると失われる判断・棄却・回数の記録を含む）を書く。作業報告に加えて、PRがあればPRのコメント（先頭行 `<!-- suzumemo-resume -->`。既にあれば同じコメントを更新）、PRが無ければtask worktreeの `.tmp/resume.md` にも同じ内容を残す。再開するAgentは、依頼を読んだら最初にこの2か所を確かめる。
- ユーザー判断待ちで止めるときは、答えてほしい質問・選択肢・推奨を報告の本文に書く。「判断待ち」とだけ書いたり、別の入力欄にだけ出したりしない。ユーザーは本文しか読まないことがある。
- Deliveryで見つけた範囲外の問題は起票に回さず対応し、依頼の完了地点・公開範囲と「PRの分け方」に従う。挙動変更は個別PR。明示的な対象外と完了地点「回答」の場合は報告だけ。その場で対応不能（承認待ち・ユーザー判断待ち・検証手段なし）なものだけ既存Issueを探し、なければ起票の可否を聞き返さず起票して番号を書く。点検は `skills/codebase-audit` の承認手順。
- 触ったworktreeに未コミット・未pushが残っていないか `git status` と `git log @{u}..` で確認し、残りを報告。repo外のworktree・一時ファイル・スクリプトも記載。完了地点 `merged` に到達した作業では、自分が作ったworktreeを `skills/workspace-preflight/references/cleanup.md` に従って片付けてから報告する。

## 他のskillとの関係

- コミット前の検証（対応表・red→green・終了コード）とPR本文・検証結果は `skills/implementation`、更新履歴ブロックの規則は `docs/development-process.md` の「PR本文の更新履歴ブロック」。
- レビューと投稿は `skills/repo-code-review`、preview同期・main昇格は `skills/preview-promotion`、委譲は `skills/agent-handoff`。
