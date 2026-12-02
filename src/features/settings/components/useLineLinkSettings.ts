import { api } from "../../../../convex/_generated/api";
import { useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { getLineLinkNavigationFeedback, isLineLinkFeedbackCode } from "./lineLinkFeedback";

/** LINE連携状態・開始・解除・feedback遷移を管理する。 */
export function useLineLinkSettings() {
  const status = useQuery(api.lineLink.queries.getStatus);
  const start = useAction(api.lineLink.actions.start);
  const unlink = useMutation(api.lineLink.mutations.unlink);
  const [searchParams] = useSearchParams();
  const feedbackQuery = searchParams.get("line");
  const location = useLocation();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState(() =>
    isLineLinkFeedbackCode(feedbackQuery)
      ? feedbackQuery
      : getLineLinkNavigationFeedback(location.state),
  );
  const [prevFeedbackQuery, setPrevFeedbackQuery] = useState(feedbackQuery);
  if (prevFeedbackQuery !== feedbackQuery) {
    setPrevFeedbackQuery(feedbackQuery);
    if (isLineLinkFeedbackCode(feedbackQuery)) setFeedback(feedbackQuery);
  }

  useEffect(() => {
    if (!isLineLinkFeedbackCode(feedbackQuery)) return;
    navigate(location.pathname, {
      replace: true,
      state: { lineLinkFeedback: feedbackQuery },
    });
  }, [feedbackQuery, location.pathname, navigate]);

  const beginLink = async () => {
    setStarting(true);
    setFeedback(null);
    try {
      const { authorizationUrl } = await start({});
      window.location.assign(authorizationUrl);
    } catch {
      setFeedback("failed");
      setStarting(false);
    }
  };
  const confirmUnlink = async () => {
    setUnlinking(true);
    try {
      await unlink({});
      setConfirmOpen(false);
      setFeedback(null);
    } catch {
      setFeedback("failed");
    } finally {
      setUnlinking(false);
    }
  };

  return {
    status,
    starting,
    unlinking,
    confirmOpen,
    feedback,
    setConfirmOpen,
    setFeedback,
    beginLink,
    confirmUnlink,
  };
}
