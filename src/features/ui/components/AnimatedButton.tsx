import { Button, CircularProgress } from "@mui/material";
import type { ButtonProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { reducedMotionTransitionNoneSx } from "../motionTransitions";

/**
 * AnimatedButton コンポーネントのプロパティ
 */
interface AnimatedButtonProps extends ButtonProps {
  /** ローディング状態を表示するかどうか */
  loading?: boolean;
}

const animatedButtonBaseSx: SxProps<Theme> = {
  transition:
    "background-color var(--motion-duration-short) var(--motion-easing-standard), opacity var(--motion-duration-short) var(--motion-easing-standard)",
  "&:active:not(:disabled)": {
    opacity: 0.85,
  },
  ...reducedMotionTransitionNoneSx,
};

/**
 * 押下時の濃淡変化を静かに返すボタンコンポーネント
 *
 * @example
 * ```tsx
 * <AnimatedButton loading={isSaving} onClick={handleSave}>
 *   保存
 * </AnimatedButton>
 * ```
 */
export function AnimatedButton({
  children,
  loading = false,
  disabled,
  fullWidth = false,
  sx,
  ...buttonProps
}: AnimatedButtonProps) {
  return (
    <Button
      {...buttonProps}
      disabled={disabled || loading}
      fullWidth={fullWidth}
      aria-busy={loading}
      sx={[animatedButtonBaseSx, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    >
      {loading ? (
        <>
          <CircularProgress size={20} color="inherit" sx={{ mr: 1 }} />
          {children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
