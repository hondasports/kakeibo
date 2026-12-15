# マージ済みworktreeの後片付け

`SKILL.md` から分けた、worktreeを消すときの使い方。判定条件の正本は `scripts/cleanup-worktrees.mjs`（先頭コメントに使い方と終了コード）。

マージ済みのworktreeは、ユーザーが削除を依頼したときだけ消す。候補を探すだけの依頼なら、一覧を返して止める。依頼が対象を名指ししていなければ（「不要なものを消して」等）、`ELIGIBLE` の候補と消えるローカルデータを示し、対象の承認を得てから消す（`AGENTS.md` の不可逆操作の契約）。自分が作っていないworktreeも同じ扱いにする。

例外: 完了地点 `merged` に到達しPRのマージを確かめた後、その作業で自分が作ったtask worktreeとローカルbranchは、scriptの判定が `ELIGIBLE` なら依頼を待たずに消す。「自分が作った」は、その作業の報告・再開情報に記録したworktreeのpathで判断する。

## 手順

1. 判定する（何も消さない）: `node scripts/cleanup-worktrees.mjs`。対象を絞るなら `--path <worktree>`（複数可）。候補ごとに `ELIGIBLE` か `KEEP: <理由>` を1行ずつ出す。
2. `KEEP` は残して理由を報告する。「要判断」（`.convex/` 等のローカルデータ）は、残すかどうかが依頼から読めなければユーザー判断待ちで止める。`.env.local` が正本と違う場合は、退避するか、ユーザーに確認する。
3. 消す: `node scripts/cleanup-worktrees.mjs --apply --path <worktree>`。ローカルbranchも消すときは `--delete-branch` を足す。`ELIGIBLE` だけが消える。
4. 出力の `VERIFIED` 行で、`git worktree list` から消えたことと、clone元の `git status` が変わっていないことを確かめる。終了コードが1なら、出力の `error:` を報告して止める。

自分のshellの作業ディレクトリが対象worktreeの中にあると `KEEP: 使用中` になるので、clone元など対象の外から実行する。E2Eの出力（`e2e-results/`）は作り直せるものとして扱う。`.convex/`（local deploymentのDBとcredential。`pnpm run dev`・`e2e:isolated` が使う）はローカルでのテスト用なので、使い終われば消してよい。次に `pnpm run dev` を起動すると作り直されるので、そのworktreeでE2Eを流すなら `pnpm run e2e:env-sync` も流し直す（`skills/local-dev-env`）。

リモートbranchは、このscriptでは消さない。scriptが守るのは、未コミットの変更・マージ済みPRと一致しないHEAD・使用中のprocess・`.env.local` の正本・ローカルデータ。大きさや古さは優先度の目安で、削除してよい根拠ではない。
