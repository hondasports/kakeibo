import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Divider,
  Skeleton,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useGroupDangerZone } from "../../hooks/useGroupDangerZone";
import { GroupMemberRemovalSection } from "./GroupMemberRemovalSection";
import { GroupOwnershipTransferSection } from "./GroupOwnershipTransferSection";
import { GroupDeleteSection } from "./GroupDeleteSection";
import { GroupDangerZoneDialogs } from "./GroupDangerZoneDialogs";

type DangerZoneState = ReturnType<typeof useGroupDangerZone>;

/** 危険な操作の読み込み中スケルトンを描画する。 */
function DangerZoneLoadingFallback() {
  return (
    <Stack aria-label="危険な操作を読み込んでいます" spacing={1.5}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
        <WarningAmberIcon color="error" />
        <Typography color="error" component="h2" variant="h5">
          危険な操作
        </Typography>
      </Stack>
      <Skeleton height={48} variant="rounded" />
    </Stack>
  );
}

/** 操作完了のsnackbar通知を描画する。 */
function DangerZoneFeedbackSnackbar({
  open,
  snackbar,
  onClose,
}: {
  open: boolean;
  snackbar: string;
  onClose: () => void;
}) {
  return (
    <Snackbar
      anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
      autoHideDuration={3000}
      onClose={onClose}
      open={open}
    >
      <Alert onClose={onClose} severity="success" variant="outlined">
        {snackbar}
      </Alert>
    </Snackbar>
  );
}

/** グループ削除を中止した理由を、利用者が閉じるまで表示する。 */
function DeletionAbortedNotice({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Snackbar
      anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
      onClose={(_event, reason) => {
        // 削除されたのかどうかを読む前に消えないよう、欄の外のクリックでは閉じない。
        if (reason !== "clickaway") onClose();
      }}
      open={open}
      sx={{
        // 閉じるまで残るので、SPではボトムナビに重ねない。
        bottom: {
          xs: "calc(var(--size-bottom-nav-height) + env(safe-area-inset-bottom) + 8px)",
          md: 24,
        },
      }}
    >
      <Alert closeText="閉じる" onClose={onClose} severity="warning">
        確認中にグループが切り替わったため、削除を中止しました。削除する場合は、対象のグループを確認してからもう一度操作してください。
      </Alert>
    </Snackbar>
  );
}

/** メンバー除外・権限譲渡・グループ削除の各セクションを並べる。 */
function DangerZoneSections({ dangerZone }: { dangerZone: DangerZoneState }) {
  return (
    <Stack spacing={2.5}>
      {dangerZone.error ? (
        <Alert severity="error" variant="outlined">
          {dangerZone.error}
        </Alert>
      ) : null}

      <GroupMemberRemovalSection
        disabled={dangerZone.isBusy}
        members={dangerZone.removableMembers}
        onRequestRemove={dangerZone.setPendingRemoveMember}
      />

      <Divider />

      <GroupOwnershipTransferSection
        disabled={dangerZone.isBusy}
        transferableMembers={dangerZone.transferableMembers}
        transferTargetUserId={dangerZone.transferTargetUserId}
        onChangeTransferTarget={dangerZone.setTransferTargetUserId}
        onRequestTransfer={dangerZone.handleRequestOwnershipTransfer}
      />

      <Divider />

      <GroupDeleteSection
        disabled={dangerZone.isBusy}
        onRequestDelete={dangerZone.handleRequestDeleteGroup}
      />
    </Stack>
  );
}

/** 危険な操作のアコーディオン本体を描画する。 */
function DangerZoneAccordion({ dangerZone }: { dangerZone: DangerZoneState }) {
  return (
    <Accordion
      className="settings-danger-zone"
      data-testid="danger-zone-section"
      disableGutters
      elevation={0}
      expanded={dangerZone.expanded}
      onChange={(_, nextExpanded) => dangerZone.setExpanded(nextExpanded)}
    >
      <AccordionSummary
        aria-controls="danger-zone-content"
        expandIcon={<ExpandMoreIcon />}
        id="danger-zone-heading"
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
          <WarningAmberIcon color="error" />
          <Typography color="error" component="h2" variant="h5">
            危険な操作
          </Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails id="danger-zone-content">
        <DangerZoneSections dangerZone={dangerZone} />
      </AccordionDetails>
    </Accordion>
  );
}

/** 危険な操作の確認ダイアログ群をhook状態へ接続する。 */
function ConnectedDangerZoneDialogs({ dangerZone }: { dangerZone: DangerZoneState }) {
  return (
    <GroupDangerZoneDialogs
      currentUserDisplayName={dangerZone.currentUserDisplayName}
      deleteConfirmationName={dangerZone.deleteConfirmationName}
      pendingDeleteGroup={dangerZone.pendingDeleteGroup}
      pendingOwnershipTransfer={dangerZone.pendingOwnershipTransfer}
      pendingRemoveMember={dangerZone.pendingRemoveMember}
      savingTarget={dangerZone.savingTarget}
      onCancelDeleteGroup={dangerZone.handleCancelDeleteGroup}
      onCancelOwnershipTransfer={() => dangerZone.setPendingOwnershipTransfer(null)}
      onCancelRemoveMember={() => dangerZone.setPendingRemoveMember(null)}
      onConfirmDeleteGroup={dangerZone.handleConfirmDeleteGroup}
      onConfirmOwnershipTransfer={dangerZone.handleConfirmOwnershipTransfer}
      onConfirmRemoveMember={dangerZone.handleConfirmRemoveMember}
      onConfirmationNameChange={dangerZone.setDeleteConfirmationName}
    />
  );
}

export function GroupDangerZoneContent() {
  const dangerZone = useGroupDangerZone();

  return (
    <>
      <DangerZoneBody dangerZone={dangerZone} />
      <DeletionAbortedNotice
        open={dangerZone.deletionAborted}
        onClose={dangerZone.dismissDeletionAborted}
      />
    </>
  );
}

/** 利用中のグループでの権限に応じて、危険な操作の欄を描画する。 */
function DangerZoneBody({ dangerZone }: { dangerZone: DangerZoneState }) {
  if (
    dangerZone.group === undefined ||
    dangerZone.groups === undefined ||
    dangerZone.members === undefined
  ) {
    return <DangerZoneLoadingFallback />;
  }
  if (dangerZone.group === null || dangerZone.group.role !== "owner") {
    return dangerZone.snackbar ? (
      <DangerZoneFeedbackSnackbar
        open
        snackbar={dangerZone.snackbar}
        onClose={() => dangerZone.setSnackbar("")}
      />
    ) : null;
  }

  return (
    <>
      <DangerZoneAccordion dangerZone={dangerZone} />
      <ConnectedDangerZoneDialogs dangerZone={dangerZone} />
      <DangerZoneFeedbackSnackbar
        open={dangerZone.snackbar !== ""}
        snackbar={dangerZone.snackbar}
        onClose={() => dangerZone.setSnackbar("")}
      />
    </>
  );
}
