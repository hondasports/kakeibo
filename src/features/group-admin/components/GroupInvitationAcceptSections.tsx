import type { GroupInvitationPreview } from "../../../../lib/domain/groups/groupInvitation";
import type { FormEvent } from "react";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { firstNameFieldNames, lastNameFieldNames } from "../lib/groupInvitationClerk";

/** 招待確認画面の見出しと説明を表示する。 */
export function GroupInvitationAcceptHeader({
  needsAccountSwitch,
  needsProfileDetails,
}: {
  needsAccountSwitch: boolean;
  needsProfileDetails: boolean;
}) {
  return (
    <Box>
      <Typography component="h1" variant="h5">
        {needsAccountSwitch
          ? "招待先のアカウントで続ける"
          : needsProfileDetails
            ? "招待を完了する"
            : "グループ招待の確認"}
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {needsAccountSwitch
          ? "招待先のアカウントで続けるには、現在のアカウントからサインアウトしてください。"
          : needsProfileDetails
            ? "認証を完了するため、名前を入力してください。参加は認証後に確認できます。"
            : "招待先と表示するグループを確認してから、参加してください。"}
      </Typography>
    </Box>
  );
}

/** 招待内容の読み込み中状態を表示する。 */
export function GroupInvitationPreviewLoading() {
  return (
    <Stack spacing={1} sx={{ alignItems: "center" }}>
      <CircularProgress aria-label="招待内容を確認中" size={28} />
      <Typography color="text.secondary" variant="body2">
        招待内容を確認しています。
      </Typography>
    </Stack>
  );
}

/** 招待先グループの説明と参加操作を表示する。 */
export function GroupInvitationDetails({
  invitation,
  needsGroupSwitch,
  switchActiveGroup,
  isCompletingInvitation,
  onSwitchActiveGroupChange,
  onAcceptInvitation,
}: {
  invitation: GroupInvitationPreview;
  needsGroupSwitch: boolean;
  switchActiveGroup: boolean;
  isCompletingInvitation: boolean;
  onSwitchActiveGroupChange: (value: boolean) => void;
  onAcceptInvitation: () => void;
}) {
  return (
    <Stack spacing={2} sx={{ width: "100%" }}>
      <Typography component="h2" variant="h6">
        {invitation.groupName}
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {invitation.invitedByName
          ? `${invitation.invitedByName}さんからの招待`
          : "グループからの招待"}
        {invitation.recipientEmail ? `（宛先: ${invitation.recipientEmail}）` : ""}
      </Typography>
      <Typography variant="body2">
        {invitation.isExistingMember
          ? "このグループにはすでに参加しています。"
          : "参加すると、このグループのメンバーと家計データを共同利用できます。"}
      </Typography>
      <Typography variant="body2">
        {needsGroupSwitch
          ? `参加後は、表示するグループが「${invitation.activeGroupName ?? "現在のグループ"}」から招待先に切り替わります。現在のグループからは退会しません。`
          : "参加後は、このグループの家計簿を表示します。"}
      </Typography>
      {needsGroupSwitch ? (
        <FormControlLabel
          control={
            <Checkbox
              checked={switchActiveGroup}
              disabled={isCompletingInvitation}
              onChange={(event) => onSwitchActiveGroupChange(event.target.checked)}
            />
          }
          label="表示するグループの切り替えに同意する"
        />
      ) : null}
      <Button
        disabled={isCompletingInvitation || (needsGroupSwitch && !switchActiveGroup)}
        onClick={onAcceptInvitation}
        size="large"
        variant="contained"
      >
        {invitation.isExistingMember ? "このグループを表示する" : "招待を受け入れて参加する"}
      </Button>
    </Stack>
  );
}

/** 招待完了に必要な姓名入力フォームを表示する。 */
export function GroupInvitationProfileForm({
  firstName,
  firstNameError,
  isCompletingInvitation,
  lastName,
  lastNameError,
  missingProfileFields,
  onFirstNameChange,
  onLastNameChange,
  onProfileDetailsSubmit,
}: {
  firstName: string;
  firstNameError: string;
  isCompletingInvitation: boolean;
  lastName: string;
  lastNameError: string;
  missingProfileFields: string[];
  onFirstNameChange: (value: string) => void;
  onLastNameChange: (value: string) => void;
  onProfileDetailsSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <Box component="form" onSubmit={onProfileDetailsSubmit} sx={{ width: "100%" }}>
      <Stack spacing={2}>
        <TextField
          autoComplete="given-name"
          disabled={isCompletingInvitation}
          error={firstNameError !== ""}
          fullWidth
          helperText={firstNameError || undefined}
          label="名"
          onChange={(event) => onFirstNameChange(event.target.value)}
          required={missingProfileFields.some((field) => firstNameFieldNames.has(field))}
          value={firstName}
        />
        <TextField
          autoComplete="family-name"
          disabled={isCompletingInvitation}
          error={lastNameError !== ""}
          fullWidth
          helperText={lastNameError || undefined}
          label="姓"
          onChange={(event) => onLastNameChange(event.target.value)}
          required={missingProfileFields.some((field) => lastNameFieldNames.has(field))}
          value={lastName}
        />
        <Button disabled={isCompletingInvitation} size="large" type="submit" variant="contained">
          招待を完了する
        </Button>
      </Stack>
    </Box>
  );
}
