import { formatSignedPercent } from "../../../../lib/domain/common/currency";

export function formatNullableSignedPercent(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return formatSignedPercent(value);
}
