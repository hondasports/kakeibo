import { InputAdornment, TextField } from "@mui/material";
import { currencyFormatter } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { extractAmountDigits } from "../../../utils/currency";

type AmountYenFieldProps = {
  ariaLabel: string;
  error: string;
  id?: string;
  label: string;
  name?: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  value: string;
};

/** 円整数の金額入力を、入力画面の主役として大きく表示する。 */
export function AmountYenField({
  ariaLabel,
  error,
  id,
  label,
  name,
  onChange,
  placeholder,
  value,
}: AmountYenFieldProps) {
  return (
    <TextField
      autoComplete="off"
      error={Boolean(error)}
      fullWidth
      helperText={error}
      id={id}
      label={label}
      name={name}
      onChange={(event) => onChange(extractAmountDigits(event.target.value))}
      placeholder={placeholder}
      size="medium"
      slotProps={{
        htmlInput: { "aria-label": ariaLabel, inputMode: "numeric" },
        input: {
          endAdornment: (
            <InputAdornment position="end" sx={{ color: "text.secondary", typography: "body2" }}>
              円
            </InputAdornment>
          ),
          sx: {
            fontSize: designTokens.typography.h4.fontSize,
            fontVariantNumeric: "tabular-nums",
            fontWeight: designTokens.typography.h4.fontWeight,
          },
        },
      }}
      value={value ? currencyFormatter.format(parseInt(value, 10)) : ""}
    />
  );
}
