import { Box } from "@mui/material";

const FIRST_RUN_STEPS = ["サインイン", "グループを作る", "最初の1件"] as const;

type FirstRunStep = 1 | 2 | 3;

/**
 * 初回の流れ（サインイン → グループ作成 → 最初の1件）のどこにいるかを文字で示す。
 * 済んだ段階は「済」、いまの段階は aria-current="step" を付ける。
 */
export function FirstRunSteps({ current }: { current: FirstRunStep }) {
  return (
    <Box
      aria-label="はじめての流れ"
      component="ol"
      sx={{
        color: "text.secondary",
        display: "flex",
        flexWrap: "wrap",
        typography: "caption",
        gap: 1.5,
        justifyContent: "center",
        listStyle: "none",
        m: 0,
        p: 0,
      }}
    >
      {FIRST_RUN_STEPS.map((label, index) => {
        const step = index + 1;
        const isDone = step < current;
        const isCurrent = step === current;
        return (
          <Box
            aria-current={isCurrent ? "step" : undefined}
            component="li"
            key={label}
            sx={{
              color: isCurrent ? "text.primary" : "inherit",
              fontWeight: isCurrent ? 700 : 400,
            }}
          >
            {step}. {label}
            {isDone ? "（済）" : ""}
          </Box>
        );
      })}
    </Box>
  );
}
