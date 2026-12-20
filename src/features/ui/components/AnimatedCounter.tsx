/**
 * AnimatedCounter コンポーネントのプロパティ
 */
interface AnimatedCounterProps {
  /** 表示する数値 */
  value: number;
  /** 数値の前に表示する接頭辞（例: "¥"） */
  prefix?: string;
  /** 数値の後に表示する接尾辞（例: "円"） */
  suffix?: string;
}

/**
 * フォーマット済みの数値を即時に表示するコンポーネント
 *
 * @example
 * ```tsx
 * <AnimatedCounter value={1234} suffix="円" />
 * ```
 */
export function AnimatedCounter({ value, prefix = "", suffix = "" }: AnimatedCounterProps) {
  const formatted = `${prefix}${value.toLocaleString("ja-JP")}${suffix}`;
  return <span data-value={formatted}>{formatted}</span>;
}
