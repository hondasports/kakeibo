import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Box, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  focusVisibleInnerOutlineSx,
  QuietLoadingLines,
  recordPrimaryLineMinHeight,
  recordSecondaryLineMinHeight,
  visuallyHiddenSx,
} from "../../ui";
import { useWeekHolidayNames } from "../hooks/useWeekHolidayNames";
import type { WeekBandDay } from "../lib/weekBand";

const fillTransition = {
  duration: designTokens.motion.duration.medium / 1000,
  ease: designTokens.motion.easing.standard,
};

const cellPaddingSx = {
  px: 0.5,
  py: { xs: 1, md: 1.5 },
  textAlign: "center",
} as const;

const expenseWeightBackgroundColors: Record<WeekBandDay["expenseWeightLevel"], string> = {
  0: "transparent",
  1: alpha(designTokens.color.primary.main, 0.06),
  2: alpha(designTokens.color.primary.main, 0.12),
  3: alpha(designTokens.color.primary.main, 0.18),
};

type WeekWeatherBandDayAction = "expense-list" | "input";

type WeekWeatherBandProps = {
  ariaLabel?: string;
  days: readonly WeekBandDay[];
  /** buttonで選んだ日の使い道。inputでは今日以前だけを選べる */
  dayAction?: WeekWeatherBandDayAction;
  inputDate?: string | null;
  /** 集計待ちのとき、日付枠だけを先に出す */
  isLoading?: boolean;
  /** 保存した日。次の操作で呼び出し側が null に戻すまで目印を付ける */
  markedDate?: string | null;
  /** PC幅では各マスに合計まで出す。スマホ幅は件数だけ */
  showTotals: boolean;
  /** 指定したときだけ、日のマスをdayActionに応じて選択できるbuttonにする */
  onDaySelect?: (day: WeekBandDay) => void;
};

function formatDayDateLabel(day: WeekBandDay, holidayName?: string): string {
  const [month, date] = day.dateLabel.split("/").map(Number);
  const descriptors = [day.weekdayLabel, day.isToday ? "今日" : null, holidayName]
    .filter(Boolean)
    .join("・");
  return `${month}月${date}日（${descriptors}）`;
}

function formatDayActionLabel(day: WeekBandDay, holidayName?: string): string {
  const dateLabel = formatDayDateLabel(day, holidayName);
  if (day.expenseCount > 0) {
    return `${dateLabel}の支出${day.expenseCount}件、合計${formatYen(day.expenseTotalYen)}へ移動`;
  }
  return `${dateLabel}は支出がありません`;
}

function formatDayInputLabel(day: WeekBandDay, holidayName?: string): string {
  return `${formatDayDateLabel(day, holidayName)}に記録する`;
}

function isDaySelectable(day: WeekBandDay, dayAction: WeekWeatherBandDayAction): boolean {
  return dayAction === "input" ? !day.isFuture : day.expenseCount > 0;
}

/** マスの中身（件数・合計、または空）。 */
function DayRecord({ day, showTotals }: { day: WeekBandDay; showTotals: boolean }) {
  if (day.expenseCount === 0) {
    return (
      <>
        <Box
          aria-hidden
          className="week-band-record-line"
          component="span"
          sx={{ display: "block", minHeight: recordPrimaryLineMinHeight }}
        >
          —
        </Box>
        {showTotals ? (
          <Box
            aria-hidden
            className="week-band-record-line"
            component="span"
            sx={{
              display: "block",
              minHeight: recordSecondaryLineMinHeight,
              typography: "caption",
            }}
          />
        ) : null}
        <Box component="span" sx={visuallyHiddenSx}>
          記録なし
        </Box>
      </>
    );
  }
  return (
    <>
      <Box
        className="week-band-count week-band-record-line"
        component="span"
        sx={{ display: "block", fontWeight: 700, minHeight: recordPrimaryLineMinHeight }}
      >
        {day.expenseCount}件
      </Box>
      {showTotals ? (
        <Box
          className="week-band-record-line"
          component="span"
          sx={{
            display: "block",
            minHeight: recordSecondaryLineMinHeight,
            typography: "caption",
          }}
        >
          {formatYen(day.expenseTotalYen)}
        </Box>
      ) : null}
    </>
  );
}

/** 件数が変わったときだけ中身を入れ替えて動かす。動きを減らす設定では即時に切り替える。 */
function AnimatedDayRecord({ day, showTotals }: { day: WeekBandDay; showTotals: boolean }) {
  const shouldReduceMotion = useReducedMotion();
  if (shouldReduceMotion) {
    return (
      <Box component="span" data-band-motion="none" sx={{ display: "block" }}>
        <DayRecord day={day} showTotals={showTotals} />
      </Box>
    );
  }
  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.span
        animate={{ opacity: 1, y: 0 }}
        data-band-motion="fill"
        exit={{ opacity: 0, y: -4 }}
        initial={{ opacity: 0, y: 6 }}
        key={`${day.expenseCount}-${day.expenseTotalYen}`}
        style={{ display: "block" }}
        transition={fillTransition}
      >
        <DayRecord day={day} showTotals={showTotals} />
      </motion.span>
    </AnimatePresence>
  );
}

/** 帯の1日分のマス。 */
function WeekWeatherBandCell({
  day,
  dayAction,
  holidayName,
  isInputTarget,
  isLoading,
  isMarked,
  showTotals,
  onDaySelect,
}: {
  day: WeekBandDay;
  dayAction: WeekWeatherBandDayAction;
  holidayName?: string;
  isInputTarget: boolean;
  isLoading: boolean;
  isMarked: boolean;
  showTotals: boolean;
  onDaySelect?: (day: WeekBandDay) => void;
}) {
  const textColor = day.isToday
    ? "primary.contrastText"
    : isInputTarget || !day.isFuture
      ? "text.primary"
      : "text.disabled";
  const holidayTextColor = day.isToday ? "inherit" : designTokens.color.brand.coralDark;
  const cellShadows = [
    isInputTarget ? `inset 0 -4px 0 0 ${designTokens.color.secondary.main}` : null,
    day.isToday && day.expenseWeightLevel > 0
      ? `inset 0 ${day.expenseWeightLevel}px 0 0 ${designTokens.color.primary.contrastText}`
      : null,
  ].filter(Boolean);
  const canSelectDay = isDaySelectable(day, dayAction);
  const content = (
    <>
      <Typography
        component="span"
        sx={{ display: "block", fontWeight: 700, typography: { xs: "body2", md: "body1" } }}
      >
        {day.weekdayLabel}
      </Typography>
      <Typography
        component="span"
        sx={{
          color: day.isToday ? "inherit" : "text.secondary",
          display: "block",
          mb: 0.75,
          typography: "caption",
        }}
      >
        <Box
          className={holidayName ? "week-band-holiday-date" : undefined}
          component="span"
          sx={{ color: holidayName ? holidayTextColor : "inherit" }}
        >
          {day.dateLabel}
        </Box>
        {holidayName ? (
          <>
            <Box
              aria-hidden
              className="week-band-holiday-visual"
              component="span"
              sx={{
                color: holidayTextColor,
                display: "block",
                fontWeight: 700,
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {showTotals ? holidayName : "祝"}
            </Box>
            <Box component="span" sx={visuallyHiddenSx}>
              {holidayName}
            </Box>
          </>
        ) : null}
        {day.isToday ? (
          <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
            今日
          </Box>
        ) : null}
        {isInputTarget ? (
          <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
            入力
          </Box>
        ) : null}
      </Typography>
      <Box
        component="span"
        sx={{
          display: "block",
          fontVariantNumeric: "tabular-nums",
          typography: { xs: "caption", md: "body2" },
          minHeight: showTotals ? "2.5em" : "1.25em",
        }}
      >
        {isLoading ? (
          <QuietLoadingLines showTotalLine={showTotals} />
        ) : (
          <AnimatedDayRecord day={day} showTotals={showTotals} />
        )}
      </Box>
      {isMarked ? (
        <Box
          component="span"
          sx={{
            display: "block",
            mt: 0.5,
            typography: "caption",
            fontWeight: 700,
          }}
        >
          ✓ 保存
        </Box>
      ) : null}
    </>
  );

  return (
    <Box
      aria-current={(!onDaySelect || isLoading) && day.isToday ? "date" : undefined}
      component="li"
      data-expense-weight={day.expenseWeightLevel}
      data-input-target={isInputTarget ? "true" : undefined}
      sx={{
        bgcolor: day.isToday
          ? "primary.main"
          : expenseWeightBackgroundColors[day.expenseWeightLevel],
        borderRight: "1px solid",
        borderColor: "divider",
        boxShadow: cellShadows.length > 0 ? cellShadows.join(", ") : "none",
        color: textColor,
        height: "100%",
        listStyle: "none",
        minWidth: 0,
        outline: isMarked ? "2px solid" : "none",
        outlineColor: "secondary.main",
        outlineOffset: "-4px",
        "&:last-of-type": { borderRight: 0 },
      }}
    >
      {onDaySelect && !isLoading ? (
        <Box
          aria-current={day.isToday ? "date" : undefined}
          aria-label={
            dayAction === "input"
              ? formatDayInputLabel(day, holidayName)
              : formatDayActionLabel(day, holidayName)
          }
          component="button"
          data-date={day.isoDate}
          disabled={!canSelectDay}
          onClick={() => onDaySelect(day)}
          sx={[
            {
              ...cellPaddingSx,
              appearance: "none",
              bgcolor: "transparent",
              border: 0,
              color: "inherit",
              cursor: canSelectDay ? "pointer" : "not-allowed",
              display: "block",
              font: "inherit",
              height: "100%",
              margin: 0,
              minHeight: designTokens.size.buttonMinHeightSp,
              width: "100%",
              "&:disabled": { cursor: "not-allowed" },
              "&:not(:disabled) .week-band-count": {
                textDecoration: "underline",
                textUnderlineOffset: "3px",
              },
            },
            focusVisibleInnerOutlineSx,
            day.isToday
              ? {
                  "&:focus-visible": { outlineColor: "primary.contrastText" },
                  "&.Mui-focusVisible": { outlineColor: "primary.contrastText" },
                }
              : {},
          ]}
          type="button"
        >
          {content}
        </Box>
      ) : (
        <Box component="span" sx={{ ...cellPaddingSx, display: "block", height: "100%" }}>
          {content}
        </Box>
      )}
    </Box>
  );
}

/**
 * 週間天気の帯。7日を1本の帯で見せ、今日を主色で強調する。
 * 並び順は渡された days の順（週の開始曜日は呼び出し側の週範囲で決まる）。
 */
export function WeekWeatherBand({
  ariaLabel = "今週の記録",
  days,
  dayAction = "expense-list",
  inputDate = null,
  isLoading = false,
  markedDate = null,
  showTotals,
  onDaySelect,
}: WeekWeatherBandProps) {
  const holidayNames = useWeekHolidayNames(days);

  if (isLoading && days.length === 0) {
    return (
      <Box
        aria-busy="true"
        aria-label={`${ariaLabel}を読み込み中`}
        role="list"
        sx={{ height: showTotals ? 120 : 88 }}
      />
    );
  }

  return (
    <Box
      aria-busy={isLoading ? "true" : undefined}
      aria-label={isLoading ? `${ariaLabel}を読み込み中` : ariaLabel}
      component="ol"
      role="list"
      sx={{
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        display: "grid",
        gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
        m: 0,
        overflow: "hidden",
        p: 0,
      }}
    >
      {days.map((day) => (
        <WeekWeatherBandCell
          day={day}
          dayAction={dayAction}
          holidayName={holidayNames[day.isoDate]}
          isInputTarget={inputDate === day.isoDate}
          isLoading={isLoading}
          isMarked={markedDate === day.isoDate}
          key={day.isoDate}
          showTotals={showTotals}
          onDaySelect={onDaySelect}
        />
      ))}
    </Box>
  );
}
