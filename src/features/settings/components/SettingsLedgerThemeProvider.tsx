import type { ReactNode } from "react";
import { QuietInteractionThemeProvider } from "../../ui";

/** 設定台帳だけに、静かな操作感と OS の reduced motion 設定を適用する。 */
export function SettingsLedgerThemeProvider({ children }: { children: ReactNode }) {
  return <QuietInteractionThemeProvider>{children}</QuietInteractionThemeProvider>;
}
