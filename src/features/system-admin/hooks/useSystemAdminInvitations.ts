import { api } from "../../../../convex/_generated/api";
import { useCallback, useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { getConvexErrorMessage } from "../../auth";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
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
  const sendInvitation = useSystemAdminReverifiedAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationSend,
  );
  const revokeInvitation = useSystemAdminReverifiedAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke,
  );
  const resendInvitation = useSystemAdminReverifiedAction(
    api.systemAdminInvitationAction.systemAdminServiceInvitationResend,
  );
  const context = useQuery(api.systemAdmins.getMySystemAdminContext);

  const [statusFilter, setStatusFilter] = useState<InvitationStatusFilter>("all");
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    items: ServiceInvitationItem[];
    totalCount: number;
    error: string;
  } | null>(null);
  const requestKey = JSON.stringify([statusFilter, appliedQuery, page, reloadKey]);
  // 取得結果は、取得したときの条件（requestKey）と一緒に持つ。条件が変わった直後は結果が古いので読み込み中にする。
  const loading = result?.key !== requestKey;
  const items = loading || !result ? [] : result.items;
  const totalCount = loading || !result ? 0 : result.totalCount;
  const loadError = loading || !result ? "" : result.error;

  useEffect(() => {
    let cancelled = false;
    listInvitations({
      ...(statusFilter === "all" ? {} : { status: statusFilter }),
      ...(appliedQuery ? { query: appliedQuery } : {}),
      limit: INVITATION_PAGE_SIZE,
      offset: page * INVITATION_PAGE_SIZE,
    })
      .then((response) => {
        if (cancelled) return;
        // 取り消しなどで件数が減り、表示中のページが範囲外になったら、最後の有効なページへ戻して取り直す。
        const lastPage = Math.max(Math.ceil(response.totalCount / INVITATION_PAGE_SIZE) - 1, 0);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setResult({
          key: requestKey,
          items: response.items,
          totalCount: response.totalCount,
          error: "",
        });
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            items: [],
            totalCount: 0,
            error: getConvexErrorMessage(cause, "招待の一覧を読み込めませんでした"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [listInvitations, statusFilter, appliedQuery, page, reloadKey, requestKey]);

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
      const result: unknown = await sendInvitation({
        email: sendEmail,
        reason: sendReason,
        redirectUrl: buildRedirectUrl(),
      });
      if (isSystemAdminReverificationHint(result)) {
        setSendError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setNotice(`「${sendEmail.trim()}」へ招待を送信しました（監査ログに記録済み）`);
      setSendEmail("");
      setSendReason("");
      setPage(0);
      reload();
    } catch (cause) {
      setSendError(
        getSystemAdminWriteErrorMessage(
          cause,
          getConvexErrorMessage(cause, "招待を送信できませんでした"),
        ),
      );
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
      const result: unknown =
        operation.kind === "revoke"
          ? await revokeInvitation({ invitationId: invitation.id, reason })
          : await resendInvitation({
              invitationId: invitation.id,
              reason,
              redirectUrl: buildRedirectUrl(),
            });
      if (isSystemAdminReverificationHint(result)) {
        setOperationError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setNotice(
        operation.kind === "revoke"
          ? `「${invitation.email}」への招待を取り消しました（監査ログに記録済み）`
          : `「${invitation.email}」へ招待メールを再送しました（監査ログに記録済み）`,
      );
      setOperation(null);
      reload();
    } catch (cause) {
      // 失敗してもClerk側の状態は変わっていることがある（再送で旧招待を取り消した後の失敗など）。一覧を取り直す。
      reload();
      setOperationError(
        getSystemAdminWriteErrorMessage(
          cause,
          getConvexErrorMessage(
            cause,
            operation.kind === "revoke"
              ? "招待を取り消せませんでした"
              : "招待を再送できませんでした",
          ),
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
      // 条件が同じでも最新の状態（メールの送信状況など）を取り直す。
      reload();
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
