import { api } from "../../../../convex/_generated/api";
import { useEffect, useRef } from "react";
import { useAction } from "convex/react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SuzumemoLoadingState } from "../../ui";
export function LineLinkCallbackPage() {
  const [searchParams] = useSearchParams();
  const complete = useAction(api.lineLink.actions.complete);
  const navigate = useNavigate();
  const hasStarted = useRef(false);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    const state = searchParams.get("state");
    const code = searchParams.get("code");
    if (!state || !code) {
      navigate("/settings?line=invalid", { replace: true });
      return;
    }
    void complete({ state, code })
      .then((result) => navigate(`/settings?line=${result.code}`, { replace: true }))
      .catch(() => navigate("/settings?line=failed", { replace: true }));
  }, [complete, navigate, searchParams]);

  return (
    <SuzumemoLoadingState
      label="LINE連携を確認中"
      message="LINE連携を確認しています"
      variant="page"
    />
  );
}
