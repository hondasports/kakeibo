---
name: preview-promotion
description: ローカルの preview をリモートと同期するとき、preview → main の昇格PRを作成・監視・マージするときに使う。未コミットのファイルがあるclone元での安全な同期と、昇格PRの作り方・BEHINDの扱いの正本。
license: Apache-2.0
---

# preview の同期と main への昇格

経路（task branch → `preview` → `main` → Production）は `docs/development-process.md` の「ブランチとDelivery経路」、`main` push後のリリースは `docs/production-release.md` を正本とする。PR作成後の監視・マージ判断は `skills/delivery-loop` に従う。

## A. ローカル preview の同期

`preview` をcheckoutしているworktree（clone元のこともあれば、`docs/development-process.md` の初回手順で作った `kakeibo-worktrees/preview` のこともある）は、未追跡・未コミットのファイルを持つことが多く、preflightはFAILする。fast-forwardだけの同期は編集に当たらないため、次の条件を満たせばpreflightのPASSなしで行ってよい（`skills/workspace-preflight` の「例外」）。

1. `git worktree list --porcelain` で `branch refs/heads/preview` のworktreeを特定し、そこで作業する。進行中のmerge・rebase・cherry-pickが無いことを確認する。
2. 保護する状態を記録する: `git status --porcelain --ignored` に出る未追跡・未コミット・ignoredの各pathのmodeとSHA-256（`node_modules` 等の生成物は除いてよい）。未コミットのpathは、indexの内容（`git ls-files -s -- <path>` のmodeとblob）も記録する。`HEAD` と、statusの分類（`??`・`!!` 等）は同期で変わりうるので保護対象に入れない。
3. `git fetch origin preview` の後、`git merge-base --is-ancestor preview origin/preview` で一直線に進めることを確かめる。`git diff --name-only preview origin/preview` のpathが、2で記録したpathと重なれば止める。
4. `git merge --ff-only --no-overwrite-ignore origin/preview` だけを実行する。reset・stash・削除・上書きで場所を空けない。
5. 2で記録した各pathのmodeとSHA-256、未コミットのpathのindexの内容が変わっていないこと、`HEAD` が `origin/preview` と同じSHAになったこと、`git rev-list --left-right --count preview...origin/preview` が `0 0` であることを確認する。

3で条件を満たさなければ同期せずに止める。4の後に5の照合が合わなければ、それ以上の操作（reset等での復元を含む）をせず、観測した差分を報告する（`AGENTS.md` の「開発ループ」の停止理由）。

## B. 昇格PR

### 作る前

- `preview` にあって `main` に無い変更がテストだけなど、利用者に見える変化が無いものだけなら、そのための昇格PRを自分から提案・作成しない。報告に「`main` に未反映（次の昇格で入る）」と書き、次に別の変更を昇格するときに一緒に入れる。ユーザーが昇格を明示的に依頼したときはこの限りではなく、昇格PRを作る（マージを本番反映の承認として扱うのは下の「監視とマージ」のとおり）。
- `gh pr list --base main --head preview --state open` で既存の昇格PRを探す。あれば新しく作らず、それを続ける。
- `git fetch origin preview main` の後、`git rev-list --left-right --count origin/main...origin/preview` と `git diff --stat origin/main...origin/preview` で取り込む範囲を確かめる。
- 取り込むPRの番号は `git log --first-parent origin/main..origin/preview` から拾う。

### PRの形

- base `main`、head `preview`。branchを新しく作らない。
- タイトルは `release: <取り込む変更の要約> を main に反映`。
- 本文は「概要」「変更内容」「リスク・確認事項」「検証」。概要に作成時のbase・head SHAと関連PR・Issue、リスクにschema・認可・環境設定の変更有無と未検証の項目を書く。
- baseが `preview` ではないため、更新履歴ブロック（`docs/development-process.md` の「PR本文の更新履歴ブロック」）は書かない。原稿は取り込む元PRの本文が正本。

### 監視とマージ

- 昇格PRのE2Eは、`preview` push時に同じHEADを検証済みとしてskipされる（`docs/development-process.md` の「PR CI E2Eの差分判定」）。代わりに、`preview-deploy.yml` の同じSHAの結果を確認する。
- `main` のruleset（`gh api repos/{owner}/{repo}/rules/branches/main`）は未解決threadがあるとマージさせない。required checksの最新化（strict）は求めないので、前回の昇格のmerge commitが `preview` に無いだけの `BEHIND` は、それだけを理由に更新しない。マージを阻んでいる条件（strictが戻っていないか・check・競合・thread）を確かめる。最新化が要るなら `gh pr update-branch <番号>` は `preview` への書き込みなので、ユーザーの明示承認を得てから実行する。
- 昇格PRのマージは本番反映の承認を兼ねる。`main` へのマージで `production-release.yml` が起動し、release candidate E2Eが成功すれば承認待ちなしでProductionへ反映される（`docs/production-release.md`）。マージは本番操作として扱い、完了地点 `merged` の明示に加えて本番反映の明示承認を得る。マージの依頼が本番反映に触れていなければ、本番に出ることを伝えて承認を待つ（承認待ち）。
- rulesetには `update` 規則があり、bypassを持つのはユーザーだけ。このrepoでは、Agentはマージを試みず、次の順でユーザーにPR画面でのマージを頼む: 承認を得る → `skills/delivery-loop` の「マージ」の条件を最新HEAD・baseで取り直す → 確かめたHEAD・baseのSHAとPRを示して、直近の昇格PRと同じmerge commitでのマージを依頼する（ユーザー操作待ち: ユーザーにしかできないbypassマージ操作）。PR画面のマージは確かめたSHAに固定されず、その後に `preview` へ入った変更まで本番に出るので、HEADを固定できる `gh pr merge <番号> --merge --match-head-commit <確かめたHEAD SHA>` を添える。このオプションはbaseを固定しないので、CLIでも画面でも、直前にHEAD・baseの両方が示したSHAと一致することを確かめてもらう。どちらかが違えばマージせず、取り直して承認からやり直す。
- マージ後は `main` の新しいSHAと、`production-release.yml` のrelease candidate E2E・Deploy Productionの結果を報告する。
