import { Box, Button, List, ListItem, TextField, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import {
  AccountDeletionBackToSettingsButton,
  AccountDeletionSupportNote,
} from "./AccountDeletionStatePanels";

type DeletionGroup = { groupId: string; groupName: string };

const focusRingSx = {
  outline: `2px solid ${designTokens.color.primary.main}`,
  outlineOffset: 2,
} as const;

const quietButtonSx = {
  "&.Mui-focusVisible, &:focus-visible": focusRingSx,
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

const inputSx = {
  minHeight: { xs: designTokens.size.buttonMinHeightSp, md: designTokens.size.inputMinHeight },
  transition: "border-color 150ms ease, box-shadow 150ms ease",
  "&.Mui-focused": focusRingSx,
  "& .MuiInputBase-input": {
    boxSizing: "border-box",
    minHeight: { xs: designTokens.size.buttonMinHeightSp, md: designTokens.size.inputMinHeight },
    py: 0,
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

function AccountDeletionGroupList({ groups }: { groups: DeletionGroup[] }) {
  return (
    <List role="list" sx={{ listStyle: "none", m: 0, mt: 0.5, p: 0 }}>
      {groups.map((group) => (
        <ListItem
          key={group.groupId}
          disableGutters
          sx={{
            borderTop: `1px solid ${designTokens.color.border.subtle}`,
            py: 0.75,
            "&:first-of-type": { borderTop: 0 },
          }}
        >
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
            {group.groupName}
          </Typography>
        </ListItem>
      ))}
    </List>
  );
}

/** 退会で外れる共有グループの影響を表示する。 */
function AccountDeletionLeavingGroups({ groups }: { groups: DeletionGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <Box component="section">
      <Typography component="h3" sx={{ fontWeight: 700 }} variant="body1">
        以下の共有グループから外れます
      </Typography>
      <AccountDeletionGroupList groups={groups} />
      <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
        これらのグループに登録されている家計データは削除されません。
      </Typography>
    </Box>
  );
}

/** 退会で完全削除されるグループの影響を表示する。 */
function AccountDeletionDeletingGroups({ groups }: { groups: DeletionGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <Box component="section">
      <Typography component="h3" sx={{ fontWeight: 700 }} variant="body1">
        以下のグループと家計データは完全に削除されます
      </Typography>
      <AccountDeletionGroupList groups={groups} />
      <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
        支出、収入、カテゴリ、レシート画像、AI下書きなどの関連データも削除され、復元できません。
      </Typography>
    </Box>
  );
}

/** 退会で影響を受けるグループとデータ範囲を表示する。 */
export function AccountDeletionImpactSections({
  groupsToDelete,
  groupsToLeave,
}: {
  groupsToDelete: DeletionGroup[];
  groupsToLeave: DeletionGroup[];
}) {
  return (
    <>
      <AccountDeletionLeavingGroups groups={groupsToLeave} />
      <AccountDeletionDeletingGroups groups={groupsToDelete} />
      <Typography color="text.secondary" variant="body1">
        Suzumemoのアカウントとログイン情報も削除されます。退会完了後は、現在のアカウントでログインできません。
      </Typography>
    </>
  );
}

/** 退会実行の確認入力と操作を表示する。 */
export function AccountDeletionConfirmationForm({
  accountEmail,
  canSubmit,
  confirmationEmail,
  confirmationText,
  error,
  submitting,
  onBack,
  onConfirmationEmailChange,
  onConfirmationTextChange,
  onSubmit,
}: {
  accountEmail: string;
  canSubmit: boolean;
  confirmationEmail: string;
  confirmationText: string;
  error: string;
  submitting: boolean;
  onBack: () => void;
  onConfirmationEmailChange: (value: string) => void;
  onConfirmationTextChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <Box component="section">
      <Typography component="h2" variant="h6">
        確認して削除を開始する
      </Typography>
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "minmax(0, 1fr)", mt: 2 }}>
        <TextField
          fullWidth
          helperText="誤操作を防ぐため「削除」と入力してください"
          label="確認用入力"
          onChange={(event) => onConfirmationTextChange(event.target.value)}
          slotProps={{ input: { sx: inputSx }, inputLabel: { shrink: true } }}
          value={confirmationText}
        />
        {accountEmail !== "" ? (
          <TextField
            fullWidth
            helperText="誤操作を防ぐため、ログイン中のメールアドレスを入力してください"
            inputMode="email"
            label="メールアドレス入力"
            onChange={(event) => onConfirmationEmailChange(event.target.value)}
            slotProps={{ input: { sx: inputSx }, inputLabel: { shrink: true } }}
            type="email"
            value={confirmationEmail}
          />
        ) : null}
        <Box component="section">
          <Typography component="h3" sx={{ fontWeight: 700 }} variant="body2">
            本人確認について
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="body2">
            本人確認の画面は英語で表示され、登録メールアドレスに届くコードの入力を求められる場合があります。
          </Typography>
        </Box>
        {error ? (
          <Typography color="error.main" role="alert" variant="body2">
            {error}
          </Typography>
        ) : null}
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "auto auto" },
            justifyContent: "start",
          }}
        >
          <Button
            color="error"
            disableRipple
            disabled={!canSubmit || submitting}
            onClick={onSubmit}
            sx={{ justifySelf: "start", width: { xs: "100%", sm: "auto" }, ...quietButtonSx }}
            variant="contained"
          >
            {submitting ? "削除を開始しています…" : "アカウントを削除する"}
          </Button>
          <AccountDeletionBackToSettingsButton onClick={onBack} />
        </Box>
        <AccountDeletionSupportNote />
      </Box>
    </Box>
  );
}
