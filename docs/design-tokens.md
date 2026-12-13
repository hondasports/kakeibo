# デザイントークン

Suzumemo では、`小さな支出と日々のメモを軽く残す` というブランド方向と、
`思いついた時に、軽く・サクッと支出や収入を記録できる静かなメモ帳` という
UI/UX コンセプトを両立するため、色・余白・角丸・タイポグラフィ・動きを
`src/designTokens.ts` に集約する。

## 方針

- すずめブラウンを主色にして、軽いメモ感と生活感を出す
- 補助色は葉色とミスト色に寄せ、かわいさを出しつつ読みやすさを保つ
- 余白は広げすぎず、入力作業に必要な情報密度を維持する
- 角丸は 8px を基本にして、柔らかいが崩れないUIにする
- コンポーネント直書きの色や余白は、できるだけ theme または CSS 変数経由に寄せる
- ブランド詳細は `docs/suzumemo-theme.md` を参照する

## トークン一覧

### 色

| グループ | 例 | 用途 |
| --- | --- | --- |
| `color.brand.sparrow` / `paper` / `leaf` / `coral` / `mist` | `#8B5E3C`, `#F7EDE2`, `#A6B28B`, `#F4A27A`, `#AAB7C4` | Suzumemo ブランドパレット |
| `color.primary` | `light` / `main` `#8B5E3C` / `dark` / `contrastText` | 主要ボタン、フォーカス、選択状態 |
| `color.secondary` | `light` / `main` `#6F7F55` / `dark` / `contrastText` | 補助操作、補助情報 |
| `color.success` / `warning` / `error` | `#5F7D4A` / `#C9734B` / `#B85A4C` | 成功・警告・エラー |
| `color.text` | `primary` `#3D2C22` / `secondary` `#765F4F` / `muted` `#9E9288` | テキスト色 |
| `color.surface` | `canvas` `#FBF8F2`, `panel` `#FFFDF8`, `sunken` `#F7EDE2`, `accent` `#F2F5EA` | 画面背景、パネル、補助面 |
| `color.border` | `subtle`, `emphasis`, `track` | 区切り線、強調枠、進捗バー下地 |
| `color.category.default` | `#8B5E3C` | カテゴリ未設定時のデフォルト色 |

### 余白

| トークン | 値 | 主な用途 |
| --- | --- | --- |
| `space.2xs` | `4px` | 極小画面の gap |
| `space.xs` | `8px` | 小さな要素間の余白 |
| `space.sm` | `12px` | 行内の gap |
| `space.md` | `16px` | 通常のカード間隔 |
| `space.panel` | `20px` | パネル内部の余白 |
| `space.lg` | `24px` | 認証画面や広めの余白 |
| `space.xl` | `32px` | ページ全体の上下余白 |

### 角丸とサイズ

| トークン | 値 | 主な用途 |
| --- | --- | --- |
| `radius.sm` | `4px` | 小さな要素 |
| `radius.md` | `8px` | ボタン、パネル、入力欄 |
| `radius.brandMark` | `12px` | ブランドロゴの枠 |
| `radius.lg` | `16px` | 大きな面・強調パネル |
| `radius.pill` | `999px` | Progress, indicator |
| `shadow.panel` | `0 12px 40px rgba(61, 44, 34, 0.08)` | 浮いたパネル |
| `size.buttonMinHeight` | `40px` | PC幅の主要ボタン |
| `size.buttonMinHeightSp` | `44px` | 900px未満のボタン・タブ・アイコンボタンのタップ対象 |
| `size.inputMinHeight` | `36px` | 入力欄 |
| `size.bottomNavHeight` | `56px` | ボトムナビゲーション |

### レイアウト

| トークン | 値 | 用途 |
| --- | --- | --- |
| `layout.contentMaxWidth` | `1120px` | 画面本文の最大幅 |
| `layout.shellInsetLg` / `md` / `sm` / `xs` | `32px` / `24px` / `16px` / `12px` | アプリシェル内側の余白 |
| `layout.workbenchSidebarMinWidth` | `320px` | 入力ワークベンチのサイドバー最小幅 |

### タイポグラフィ

書体は `typography.fontFamily` の先頭の Zen Kaku Gothic New。`src/main.tsx` で `@fontsource/zen-kaku-gothic-new` の 400・500・700 を読み込み、アプリと同じオリジンから配信する（本番CSPの `style-src 'self'` のため、Google Fonts のCSSは読み込まない）。読み込み前や対象外の文字は、OSの角ゴシック（ヒラギノ角ゴ・游ゴシック等）で表示する。

| トークン | 値 | 用途 |
| --- | --- | --- |
| `typography.fontFamily` | `"Zen Kaku Gothic New", ...` | 全体の書体（MUI theme と `--font-family-sans`） |
| `typography.h4` | `1.75rem / 700` | ページ見出し |
| `typography.h5` | `1.25rem / 700` | パネル見出し |
| `typography.h6` | `1rem / 700` | セクション見出し |
| `typography.body1` | `1rem / 400` | 本文 |
| `typography.body2` | `0.875rem / 400` | 補助文 |
| `typography.caption` | `0.75rem / 500` | 小ラベル |

### 動き

| トークン | 値 | CSS 変数 | 用途 |
| --- | --- | --- | --- |
| `motion.duration.short` | `150`（ms） | `--motion-duration-short` | 押下・ホバー・小さな表示の切り替え |
| `motion.duration.medium` | `300`（ms） | `--motion-duration-medium` | ページ遷移、面の出入り |
| `motion.duration.long` | `500`（ms） | `--motion-duration-long` | 数値の変化（`AnimatedCounter`） |
| `motion.easing.standard` | `[0.25, 0.1, 0.25, 1]` | `--motion-easing-standard` | 標準の加減速 |
| `motion.spring.press` | `stiffness 400 / damping 17` | なし | ボタン押下の反応（`AnimatedButton`） |

- 動きは状態の変化（保存・追加・切り替え）を伝える用途に使い、飾りのためだけに動かさない
- `prefers-reduced-motion` を尊重する。アプリ全体は `MotionConfig reducedMotion="user"`（`src/main.tsx`）で framer-motion の動きを抑え、数値の変化は即時に切り替える
- `duration` はミリ秒で持つ。framer-motion の秒指定へは 1000 で割って渡す
- MUI 部品の既定の動き（`theme.transitions`）は変更していない

## 実装ルール

- MUI コンポーネントでは `theme.palette.*` と `theme.typography.*` を優先する
- CSS で使う必要がある値は `MuiCssBaseline` から `:root` の CSS 変数として公開する
- 新しい色を直接 `sx={{ bgcolor: "#..." }}` に書く前に、既存トークンで表現できないか確認する
- `App.css` のレイアウト系クラスは CSS 変数を参照し、画面幅ごとの差分だけを media query に残す
- `designTokens.ts` の `rootCssVariables` から `:root` の CSS 変数を生成する

## 追加時のチェック

- その値は既存トークンの言い換えではないか
- 入力画面の情報密度を落とさないか
- ダッシュボード、入力画面、サマリー画面で横断的に使う値か
- CSS 変数に公開する必要があるか、それとも MUI theme だけで足りるか

## Agent Skill

トークンの追加・変更を含むUI作業では、Capability Skill `skills/ui-design` も確認する。外部Skill `web-design-guidelines` の汎用チェックを使う場合も、視覚値の正本はこのドキュメントと `src/designTokens.ts` とし、外部の推奨だけで新しい色・余白・角丸を直書きしない。
