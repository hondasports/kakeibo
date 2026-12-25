# E2E確認点

spec作成の手順は `skills/e2e-spec-authoring` を正本とする。ここではレビューで確認する点だけを挙げる。

## 受入条件との対応

- browser層の受入条件が適切なテストで確認されているか。E2Eが不要な場合は、代替のテスト層と残る保証の差を確認する（判断は `skills/test-design`）
- 認可はサーバー側で確認し、画面の出し分けや結合経路をE2Eでも確認する必要があるか判断したか

## E2Eタグ

- 新規・変更した `test(` にタグ（`@smoke` / `@public` / `@staging`）が付いているか。CIのE2Eはタグ経由でだけ選定するため、タグなしテストはどこでも実行されない

## specの作法

- @smoke / @public のタグ付けが既存specの規約に揃っているか
- データは `e2e/helpers/seed.ts` のhelperで作り、`e2e/helpers/cleanup.ts` で後始末しているか（操作の副作用で作られたデータを含む）。管理者検索・所属fixtureは `e2e/helpers/cleanup.ts` の専用helperを使う。spec間で状態を共有していないか
- `waitForTimeout` 等の固定sleepを使わず、web-first assertionで待っているか
- レシート抽出は `RECEIPT_IMAGE_EXTRACTOR_MODE=mock` 前提で、実OpenAI APIを呼んでいないか

## 実行範囲

- PR上のE2E要否は `scripts/classify-e2e-relevance.mjs` が判定する。手動でskipを判断していないか
