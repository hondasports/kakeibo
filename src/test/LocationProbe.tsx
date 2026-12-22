import { useLocation } from "react-router-dom";

/** 現在のpathnameとsearchをテストから観測するprobe。 */
export function LocationProbe({ testId }: { testId?: string } = {}) {
  const location = useLocation();
  return <div data-testid={testId}>{`${location.pathname}${location.search}`}</div>;
}
