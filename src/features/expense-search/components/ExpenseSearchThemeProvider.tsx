import type { ReactNode } from "react";
import { QuietInteractionThemeProvider } from "../../ui";

/** 履歴検索に静かな操作感を適用する。 */
export function ExpenseSearchThemeProvider({ children }: { children: ReactNode }) {
  return <QuietInteractionThemeProvider>{children}</QuietInteractionThemeProvider>;
}
