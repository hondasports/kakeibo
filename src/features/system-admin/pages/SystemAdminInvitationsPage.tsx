import { Alert, Snackbar } from "@mui/material";
import { SystemAdminErrorBoundary } from "../components/SystemAdminErrorBoundary";
import { SystemAdminInvitationList } from "../components/SystemAdminInvitationList";
import { SystemAdminInvitationOperationDialog } from "../components/SystemAdminInvitationOperationDialog";
import { SystemAdminInvitationSendForm } from "../components/SystemAdminInvitationSendForm";
import { useSystemAdminInvitations } from "../hooks/useSystemAdminInvitations";
import { SystemAdminErrorState, SystemAdminPageFrame } from "./SystemAdminPageFrame";

export function SystemAdminInvitationsPage() {
  return (
    <SystemAdminErrorBoundary
      label="SystemAdminInvitationsPage"
      renderError={(retry) => (
        <SystemAdminPageFrame title="招待">
          <SystemAdminErrorState onRetry={retry} />
        </SystemAdminPageFrame>
      )}
    >
      <SystemAdminInvitationsContent />
    </SystemAdminErrorBoundary>
  );
}

function SystemAdminInvitationsContent() {
  const invitations = useSystemAdminInvitations();

  return (
    <SystemAdminPageFrame
      description="システムへの招待を送り、状態を確認します。招待の状態はClerkが管理しています。"
      title="招待"
    >
      <SystemAdminInvitationSendForm
        email={invitations.sendEmail}
        error={invitations.sendError}
        onEmailChange={invitations.setSendEmail}
        onReasonChange={invitations.setSendReason}
        onSubmit={() => void invitations.submitSend()}
        reason={invitations.sendReason}
        sending={invitations.sending}
      />
      <Alert severity="info" variant="outlined">
        Clerk
        Dashboardから作られた招待は「不明（Dashboard作成）」と表示されます。招待メールの送信状況は、この画面から作った招待にだけ表示されます。
      </Alert>
      <SystemAdminInvitationList
        error={invitations.loadError}
        items={invitations.items}
        loading={invitations.loading}
        onPageChange={invitations.setPage}
        onQueryChange={invitations.setQueryInput}
        onResend={(invitation) => invitations.requestOperation("resend", invitation)}
        onRetry={invitations.reload}
        onRevoke={(invitation) => invitations.requestOperation("revoke", invitation)}
        onSearch={invitations.applyQuery}
        onStatusFilterChange={invitations.changeStatusFilter}
        page={invitations.page}
        queryInput={invitations.queryInput}
        statusFilter={invitations.statusFilter}
        totalCount={invitations.totalCount}
      />
      <SystemAdminInvitationOperationDialog
        confirming={invitations.operating}
        environment={invitations.environment}
        error={invitations.operationError}
        invitation={invitations.operation?.invitation ?? null}
        kind={invitations.operation?.kind ?? null}
        onCancel={invitations.cancelOperation}
        onConfirm={(reason) => void invitations.executeOperation(reason)}
      />
      <Snackbar
        autoHideDuration={6000}
        message={invitations.notice}
        onClose={invitations.dismissNotice}
        open={Boolean(invitations.notice)}
      />
    </SystemAdminPageFrame>
  );
}
