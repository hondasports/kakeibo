import { Box, Button, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { designTokens } from "../../../designTokens";
import {
  focusVisibleOutlineSx,
  QuietInteractionThemeProvider,
  reducedMotionTransitionNoneSx,
} from "../../ui";
import { CURRENT_WEEK_INPUT_PATH } from "../../../../lib/domain/common/appRoutes";

const guideSections = [
  {
    title: "今日の1件",
    description:
      "はじめて使うときは、グループを作ると「今日の1件」の画面が開きます。そこで最初の支出を記録します。",
    points: [
      "金額を入れて種類を選び、「保存する」を押します。",
      "保存すると「今週の記録」の帯でその日のマスが埋まり、「✓ 保存」の目印が付きます。",
      "次は「レシートを撮ってAIに下書きしてもらう」か「ダッシュボードへ」を選べます。",
    ],
  },
  {
    title: "入力",
    description: "ダッシュボードやナビの「入力」から、手入力とレシート入力を同じ画面で使えます。",
    points: [
      "支出は金額とカテゴリを中心に入力し、「保存する」を押します。収入は金額と「収入の内容・メモ」を入力します。",
      "保存後も入力画面に留まり、次の1件を入力できます。支出を保存した日は、帯のマスも埋まります。",
      "帯は日ごとの支出件数（PCでは合計も）を示し、今日は「今日」、入力対象の日は「入力」の文字でも分かります。収入は帯の件数・合計に数えません。",
    ],
  },
  {
    title: "レシート入力",
    description:
      "レシート画像からAIが作るのは下書きです。内容を確認するまで支出として登録されません。",
    points: [
      "「画像を読み取る」または「カメラで撮影」からレシート画像を追加します。",
      "AI読み取りは「下書き → 確認 → 登録」の流れです。日付や金額などの内容を確認し、必要なら直します。",
      "確認が済んだ下書きは「まとめて登録」から進め、件数と合計を確かめて「登録する」を押します。",
    ],
  },
  {
    title: "今週のダッシュボード",
    description: "今週7日の帯と集計を開いてすぐ確認できます。",
    points: [
      "帯はその週の日ごとの支出件数を示し、今日は「今日」の文字でも区別できます。",
      "週が未完了なら「支出・収入を入力する」、完了済みなら「今週のサマリーを見る」が目立つボタンに切り替わります。",
      "月や年へは「今月の月次サマリーを見る」「今年の年次サマリーを見る」から進めます。",
    ],
  },
  {
    title: "週次サマリー",
    description: "合計支出やカテゴリ別支出に加えて、帯から日ごとの支出へ移れます。",
    points: [
      "帯は日ごとの支出件数を示します。支出のある日を選ぶと、その日の最初の支出へ移動できます。",
      "支出のない日は「—」で押せません。今日は「今日」の文字でも区別できます。",
      "「週別支出推移」と「支出一覧」で、その週の使い方を振り返ります。",
    ],
  },
  {
    title: "月次サマリー",
    description: "週の帯を積んだ形で月全体を見渡せます。",
    points: [
      "「週ごとの支出」では、週ごとの帯が縦に並び、日ごとの支出件数（PCでは合計も）を確認できます。今日は「今日」の文字でも区別できます。",
      "日を選ぶとその日の支出・収入一覧に絞り込めます。「月外」と「これから」の日は選べません。",
    ],
  },
  {
    title: "年次サマリー",
    description: "1年の支出・収入と月ごとの偏りを確認できます。",
    points: [
      "「月ごとの支出」の12か月一覧で、支出の大きさを同じ縮尺で比べられます。",
      "月の行を選ぶと、その月の「月次サマリー」へ移れます。",
    ],
  },
  {
    title: "履歴検索",
    description: "期間・キーワード・カテゴリなどの条件で過去の明細を探せます。",
    points: [
      "「検索条件」で条件を入れると、「結果の概要」「期間推移」「カテゴリ別支出」「前期間との比較」を同じ画面で確認できます。",
      "支出一覧や収入一覧では、見つけた明細の内容確認や修正ができます。",
    ],
  },
  {
    title: "設定",
    description: "入力に使うカテゴリや週の始まり、グループのメンバーを管理します。",
    points: [
      "「カテゴリ」では追加・変更・無効化ができます。",
      "「週の設定」では「週の始まり」を選び、「変更を保存」で反映します。",
      "「グループ」ではメンバーを招待し、同じ家計データを共有できます。",
    ],
  },
] as const;

const actionSx = {
  ...focusVisibleOutlineSx,
  minHeight: designTokens.size.buttonMinHeightSp,
  whiteSpace: "normal",
  ...reducedMotionTransitionNoneSx,
} as const;

function GuideSection({
  index,
  section,
}: {
  index: number;
  section: (typeof guideSections)[number];
}) {
  const isFirst = index === 0;

  return (
    <Box
      component="li"
      sx={{
        borderTop: isFirst ? 0 : `1px solid ${designTokens.color.border.subtle}`,
        display: "grid",
        gap: { xs: 1, md: 2.5 },
        gridTemplateColumns: { md: "max-content minmax(0, 1fr)" },
        minWidth: 0,
        pt: isFirst ? 0 : { xs: 3, md: 3.5 },
      }}
    >
      <Typography
        aria-hidden
        component="span"
        sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
        variant="h6"
      >
        {String(index + 1).padStart(2, "0")}
      </Typography>
      <Box component="section" sx={{ minWidth: 0 }}>
        <Typography component="h2" variant="h5">
          {section.title}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body1">
          {section.description}
        </Typography>
        <Box
          component="ul"
          sx={{
            display: "grid",
            gap: 0.75,
            m: 0,
            mt: 1.25,
            pl: 2.5,
          }}
        >
          {section.points.map((point) => (
            <Typography
              component="li"
              key={point}
              sx={{ overflowWrap: "anywhere" }}
              variant="body2"
            >
              {point}
            </Typography>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

export function GuidePage() {
  return (
    <QuietInteractionThemeProvider>
      <Box className="app-main" sx={{ maxWidth: 640, minWidth: 0 }}>
        <Stack spacing={{ xs: 3, md: 4 }}>
          <Box sx={{ borderBottom: `1px solid ${designTokens.color.border.subtle}`, pb: 2.5 }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Box
                alt=""
                component="img"
                height={32}
                src="/suzumemo-app-icon.svg"
                sx={{ flexShrink: 0 }}
                width={32}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  sx={{ color: "text.secondary", display: "block", fontWeight: 700 }}
                  variant="caption"
                >
                  Suzumemo
                </Typography>
                <Typography component="h1" variant="h4">
                  使い方
                </Typography>
              </Box>
            </Stack>
            <Typography color="text.secondary" sx={{ mt: 1.5 }} variant="body1">
              週の記録をつけて、あとから見返す流れを、今の画面の名前で短く確認できます。
            </Typography>
          </Box>

          <Box
            aria-label="使い方の流れ"
            component="ol"
            role="list"
            sx={{
              display: "grid",
              gap: { xs: 3, md: 3.5 },
              listStyle: "none",
              m: 0,
              p: 0,
            }}
          >
            {guideSections.map((section, index) => (
              <GuideSection index={index} key={section.title} section={section} />
            ))}
          </Box>

          <Box sx={{ borderTop: `1px solid ${designTokens.color.border.subtle}`, pt: 2.5 }}>
            <Typography component="h2" variant="h6">
              ここから開けます
            </Typography>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{ alignItems: { xs: "stretch", sm: "center" }, flexWrap: "wrap", mt: 1.5 }}
              useFlexGap
            >
              <Button
                component={RouterLink}
                sx={actionSx}
                to={CURRENT_WEEK_INPUT_PATH}
                variant="contained"
              >
                支出・収入を入力する
              </Button>
              <Button
                component={RouterLink}
                sx={actionSx}
                to={`/months/${getCurrentMonth()}`}
                variant="outlined"
              >
                今月の月次サマリーを見る
              </Button>
              <Button component={RouterLink} sx={actionSx} to="/search" variant="text">
                履歴検索
              </Button>
              <Button component={RouterLink} sx={actionSx} to="/settings" variant="text">
                設定
              </Button>
            </Stack>
          </Box>
        </Stack>
      </Box>
    </QuietInteractionThemeProvider>
  );
}
