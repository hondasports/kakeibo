import type { ReactElement } from "react";
import { useNavigation } from "react-router-dom";
import { MonthlySummaryRouteFallback } from "./MonthlySummaryRouteFallback";
import { YearlySummaryRouteFallback } from "./YearlySummaryRouteFallback";

export function NavigationPendingOutlet({ outlet }: { outlet: ReactElement | null }) {
  const navigation = useNavigation();
  const pendingPath = navigation.location?.pathname ?? "";
  const isMonthlyNavigationPending =
    navigation.state !== "idle" && pendingPath.startsWith("/months/");
  const isYearlyNavigationPending =
    navigation.state !== "idle" && pendingPath.startsWith("/years/");

  if (isMonthlyNavigationPending) {
    return <MonthlySummaryRouteFallback />;
  }
  if (isYearlyNavigationPending) {
    return <YearlySummaryRouteFallback />;
  }
  return outlet;
}
