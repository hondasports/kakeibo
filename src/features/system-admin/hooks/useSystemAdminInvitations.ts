import { api } from "../../../../convex/_generated/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { getConvexErrorMessage } from "../../auth";
import { SERVICE_INVITATION_ACCEPT_PATH } from "../../../../lib/domain/groups/clerkInvitations";
import type { ServiceInvitationStatus } from "../../../../lib/domain/systemAdmin/serviceInvitation";

export const INVITATION_PAGE_SIZE = 20;

export type ServiceInvitationItem = FunctionReturnType<
  typeof api.systemAdminInvitationAction.systemAdminServiceInvitationList
>["items"][number];

export type InvitationStatusFilter = ServiceInvitationStatus | "all";

type Operation = { kind: "revoke" | "resend"; invitation: ServiceInvitationItem };

/** 招待メールの戻り先（招待を受ける画面）の絶対URL。許可originかどうかはサーバーが検証する。 */
function buildRedirectUrl() {
  return `${window.location.origin}${SERVICE_INVITATION_ACCEPT_PATH}`;
}

/** 管理者画面のシステム招待（送信・一覧・取り消し・再送）の状態と操作をまとめる。 */
export function useSystemAdminInvitations() {
  const listInvitations = useAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationList,
  );
  const sendInvitation = useAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationSend,
  );
  const revokeInvitation = useAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke,
  );
  const resendInvitation = useAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationResend,
  );
  const context = useQuery(api.systemAdmins.getMySystemAdminContext);

  const [statusFilter, setStatusFilter] = useState<InvitationStatusFilter>("all");
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [items, setItems] = useState<ServiceInvitationItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const current = ++requestId.current;
    setLoading(true);
    setLoadError("");
    listInvitations({
      ...(statusFilter === "all" ? {} : { status: statusFilter }),
      ...(appliedQuery ? { query: appliedQuery } : {}),
      limit: INVITATION_PAGE_SIZE,
      offset: page * INVITATION_PAGE_SIZE,
    })
      .then((result) => {
        if (requestId.current !== current) return;
        setItems(result.items);
        setTotalCount(result.totalCount);
      })
      .catch((cause: unknown) => {
        if (requestId.current !== current) return;
        setItems([]);
        setTotalCount(0);
        setLoadError(getConvexErrorMessage(cause, "招待の一覧を読み込めませんでした"));
      })
      .finally(() => {
        if (requestId.current === current) setLoading(false);
      });
  }, [listInvitations, statusFilter, appliedQuery, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const [sendEmail, setSendEmail] = useState("");
  const [sendReason, setSendReason] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [notice, setNotice] = useState("");

  const submitSend = async () => {
    setSending(true);
    setSendError("");
    setNotice("");
    try {
      await sendInvitation({
        email: sendEmail,
        reason: sendReason,
        redirectUrl: buildRedirectUrl(),
      });
      setNotice(`「${sendEmail.trim()}」へ招待を送信しました（監査ログに記録済み）`);
      setSendEmail("");
      setSendReason("");
      setPage(0);
      reload();
    } catch (cause) {
      setSendError(getConvexErrorMessage(cause, "招待を送信できませんでした"));
    } finally {
      setSending(false);
    }
  };

  const [operation, setOperation] = useState<Operation | null>(null);
  const [operating, setOperating] = useState(false);
  const [operationError, setOperationError] = useState("");

  const requestOperation = (kind: Operation["kind"], invitation: ServiceInvitationItem) => {
    setOperation({ kind, invitation });
    setOperationError("");
  };
  const cancelOperation = () => {
    if (!operating) setOperation(null);
  };

  const executeOperation = async (reason: string) => {
    if (!operation) return;
    setOperating(true);
    setOperationError("");
    try {
      const { invitation } = operation;
      if (operation.kind === "revoke") {
        await revokeInvitation({ invitationId: invitation.id, reason });
        setNotice(`「${invitation.email}」への招待を取り消しました（監査ログに記録済み）`);
      } else {
        await resendInvitation({
          invitationId: invitation.id,
          reason,
          redirectUrl: buildRedirectUrl(),
        });
        setNotice(`「${invitation.email}」へ招待メールを再送しました（監査ログに記録済み）`);
      }
      setOperation(null);
      reload();
    } catch (cause) {
      setOperationError(
        getConvexErrorMessage(
          cause,
          operation.kind === "revoke" ? "招待を取り消せませんでした" : "招待を再送できませんでした",
        ),
      );
    } finally {
      setOperating(false);
    }
  };

  return {
    environment: context?.environment ?? "development",
    statusFilter,
    changeStatusFilter: (value: InvitationStatusFilter) => {
      setStatusFilter(value);
      setPage(0);
    },
    queryInput,
    setQueryInput,
    applyQuery: () => {
      setAppliedQuery(queryInput.trim());
      setPage(0);
    },
    page,
    setPage,
    items,
    totalCount,
    loading,
    loadError,
    reload,
    sendEmail,
    setSendEmail,
    sendReason,
    setSendReason,
    sending,
    sendError,
    submitSend,
    notice,
    dismissNotice: () => setNotice(""),
    operation,
    operating,
    operationError,
    requestOperation,
    cancelOperation,
    executeOperation,
  };
}
