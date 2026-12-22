import { Children, type ReactNode } from "react";
import { Box, Skeleton, Stack, Typography } from "@mui/material";

type SummaryStatProps = {
  label: string;
  value: ReactNode;
  /** 画面の主役の値（支出）。ほかの値より一段大きくする */
  prominent?: boolean;
  /** 値の文字色。省略時は `text.primary` */
  color?: string;
  /** 補助色・通常の太さにする（前週データなしなど、値が無いとき） */
  muted?: boolean;
  /** 値の下に小さく添える補足 */
  detail?: ReactNode;
  isLoading?: boolean;
  /** 読込スケルトンを動かさない画面向け（年次） */
  staticSkeleton?: boolean;
  className?: string;
};

/** 集計値1つ。ラベルを上、値を下に左揃えで置き、主役だけ値を大きくする。 */
export function SummaryStat({
  label,
  value,
  prominent = false,
  color = "text.primary",
  muted = false,
  detail,
  isLoading = false,
  staticSkeleton = false,
  className,
}: SummaryStatProps) {
  return (
    <Stack
      aria-label={label}
      className={className}
      data-metric={label}
      data-prominent={prominent ? "true" : undefined}
      role="group"
      spacing={0.5}
      sx={{ minWidth: 0, textAlign: "left" }}
    >
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {label}
      </Typography>
      {isLoading ? (
        <Skeleton
          animation={staticSkeleton ? false : "pulse"}
          data-testid="summary-stat-skeleton"
          height={prominent ? 44 : 32}
          variant="text"
          width={112}
        />
      ) : (
        <Typography
          component="strong"
          sx={{
            color: muted ? "text.secondary" : color,
            display: "block",
            // typography の md 規則が font-weight も上書きするため、fontWeight も同じ breakpoint で指定する
            typography: prominent ? { xs: "h5", md: "h4" } : { xs: "h6", md: "h5" },
            fontVariantNumeric: "tabular-nums",
            fontWeight: muted ? { xs: 400, md: 400 } : { xs: 700, md: 700 },
            overflowWrap: "anywhere",
          }}
        >
          {value}
        </Typography>
      )}
      {detail !== undefined && (
        <Typography
          sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
          variant="caption"
        >
          {detail}
        </Typography>
      )}
    </Stack>
  );
}

/** 集計値を並べる枠。md 以上は値の数だけ列にし、xs は2列で主役を1行目いっぱいに置く。 */
export function SummaryStatGrid({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const columns = Children.toArray(children).length;
  return (
    <Box
      className={className}
      sx={{
        display: "grid",
        gap: { xs: 2, md: 3 },
        gridTemplateColumns: {
          xs: "repeat(2, minmax(0, 1fr))",
          md: `repeat(${columns}, minmax(0, 1fr))`,
        },
        "& > [data-prominent='true']": {
          gridColumn: { xs: "1 / -1", md: "auto" },
        },
      }}
    >
      {children}
    </Box>
  );
}
