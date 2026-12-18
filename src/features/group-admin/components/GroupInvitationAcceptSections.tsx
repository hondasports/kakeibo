import type { GroupInvitationPreview } from "../../../../lib/domain/groups/groupInvitation";
import type { FormEvent } from "react";
import { useReducedMotion } from "framer-motion";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { designTokens } from "../../../designTokens";
import { SuzumemoLogoLockup } from "../../ui";
import { firstNameFieldNames, lastNameFieldNames } from "../lib/groupInvitationClerk";

const focusVisibleOutline = {
  outline: "2px solid",
  outlineColor: "primary.main",
  outlineOffset: "2px",
} as const;

const reducedMotionControlSx = {
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

const actionButtonSx = {
  width: "100%",
  minHeight: {
    xs: designTokens.size.buttonMinHeightSp,
    md: designTokens.size.buttonMinHeight,
  },
  "&:focus-visible": focusVisibleOutline,
  "&.Mui-focusVisible": focusVisibleOutline,
  ...reducedMotionControlSx,
} as const;

const centeredAccountSwitchActionSx = {
  width: { xs: "100%", sm: "auto" },
  "&.Mui-focusVisible, &:focus-visible": focusVisibleOutline,
} as const;

const checkboxSx = {
  width: designTokens.size.buttonMinHeightSp,
  height: designTokens.size.buttonMinHeightSp,
  "&:has(input:focus-visible)": focusVisibleOutline,
  "&.Mui-focusVisible": focusVisibleOutline,
  ...reducedMotionControlSx,
} as const;

const textFieldInputSx = {
  minHeight: {
    xs: designTokens.size.buttonMinHeightSp,
    md: designTokens.size.inputMinHeight,
  },
  "& .MuiInputBase-input": {
    minHeight: {
      xs: designTokens.size.buttonMinHeightSp,
      md: designTokens.size.inputMinHeight,
    },
    boxSizing: "border-box",
    py: 0,
  },
} as const;

export function InvitationAcceptBrand() {
  return <SuzumemoLogoLockup centered width="min(220px, 72vw)" />;
}

export function GroupInvitationProgress({ label, message }: { label: string; message: string }) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  return (
    <Stack spacing={1} role="status" sx={{ alignItems: "flex-start" }}>
      {shouldReduceMotion ? null : <CircularProgress aria-label={label} size={28} />}
      <Typography color="text.secondary" variant="body2">
        {message}
      </Typography>
    </Stack>
  );
}

export function InvitationAcceptHeader({
  defaultDescription,
  defaultHeading,
  missingToken = false,
  missingTokenDescription,
  needsAccountSwitch,
  needsProfileDetails,
  profileDetailsDescription,
}: {
  defaultDescription: string;
  defaultHeading: string;
  missingToken?: boolean;
  missingTokenDescription?: string;
  needsAccountSwitch: boolean;
  needsProfileDetails: boolean;
  profileDetailsDescription: string;
}) {
  const heading = needsAccountSwitch
    ? "招待先のアカウントで続ける"
    : needsProfileDetails
      ? "招待を完了する"
      : defaultHeading;
  const description = missingToken
    ? (missingTokenDescription ?? defaultDescription)
    : needsAccountSwitch
      ? "招待先のアカウントで続けるには、現在のアカウントからサインアウトしてください。"
      : needsProfileDetails
        ? profileDetailsDescription
        : defaultDescription;

  return (
    <Box>
      <Typography component="h1" sx={{ fontWeight: 700 }} variant="h4">
        {heading}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
        {description}
      </Typography>
    </Box>
  );
}

/** 招待確認画面の見出しと説明を表示する。 */
export function GroupInvitationAcceptHeader({
  needsAccountSwitch,
  needsProfileDetails,
  missingToken = false,
}: {
  needsAccountSwitch: boolean;
  needsProfileDetails: boolean;
  missingToken?: boolean;
}) {
  return (
    <InvitationAcceptHeader
      defaultDescription="招待先と表示するグループを確認してから、参加してください。"
      defaultHeading="グループ招待の確認"
      missingToken={missingToken}
      missingTokenDescription="招待リンクを確認できませんでした。招待メールのリンクを開き直してください。"
      needsAccountSwitch={needsAccountSwitch}
      needsProfileDetails={needsProfileDetails}
      profileDetailsDescription="認証を完了するため、名前を入力してください。参加は認証後に確認できます。"
    />
  );
}

/** 招待内容の読み込み中状態を表示する。 */
export function GroupInvitationPreviewLoading() {
  return <GroupInvitationProgress label="招待内容を確認中" message="招待内容を確認しています。" />;
}

export function InvitationAccountSwitchAction({
  isCompletingInvitation,
  layout,
  onAccountSwitch,
}: {
  isCompletingInvitation: boolean;
  layout: "centered" | "form";
  onAccountSwitch: () => void;
}) {
  return (
    <Button
      disabled={isCompletingInvitation}
      onClick={onAccountSwitch}
      size="large"
      sx={layout === "form" ? actionButtonSx : centeredAccountSwitchActionSx}
      variant="contained"
    >
      アカウントを切り替える
    </Button>
  );
}

function getSwitchDescription(
  invitation: GroupInvitationPreview,
  needsGroupSwitch: boolean,
): string {
  if (needsGroupSwitch) {
    const action = invitation.isExistingMember ? "このグループを表示すると" : "参加後は";
    return `${action}、表示するグループが「${invitation.activeGroupName ?? "現在のグループ"}」から招待先に切り替わります。`;
  }
  if (invitation.activeGroupId && invitation.isExistingMember) {
    return "表示するグループの切り替えはありません。すでにこのグループを表示しています。";
  }
  if (invitation.isExistingMember) {
    return "表示するグループの切り替えはありません。このグループの家計簿を表示します。";
  }
  return "表示するグループの切り替えはありません。参加後は、このグループの家計簿を表示します。";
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
  const sharingDescription = invitation.isExistingMember
    ? "このグループでは、メンバーと家計データを共同利用できます。"
    : "参加すると、このグループのメンバーと家計データを共同利用できます。";
  const switchDescription = getSwitchDescription(invitation, needsGroupSwitch);
  const membershipDescription = invitation.isExistingMember
    ? "この操作で、既存のグループ所属はそのまま残ります。"
    : "参加しても、既存のグループ所属はそのまま残ります。";

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0, width: "100%" }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h2" sx={{ fontWeight: 700, overflowWrap: "anywhere" }} variant="h5">
          {invitation.groupName}
        </Typography>
        <Typography
          color="text.secondary"
          sx={{ mt: 0.75, overflowWrap: "anywhere" }}
          variant="body2"
        >
          {invitation.invitedByName
            ? `${invitation.invitedByName}さんからの招待`
            : "グループからの招待"}
          {invitation.recipientEmail ? `（宛先: ${invitation.recipientEmail}）` : ""}
        </Typography>
      </Box>
      <Divider />
      <Box
        aria-labelledby="group-invitation-sharing-heading"
        component="section"
        sx={{ minWidth: 0 }}
      >
        <Stack spacing={1.25}>
          <Typography
            component="h3"
            id="group-invitation-sharing-heading"
            sx={{ fontWeight: 700 }}
            variant="h6"
          >
            このグループで共有されること
          </Typography>
          {invitation.isExistingMember ? (
            <Typography sx={{ fontWeight: 700 }} variant="body2">
              このグループにはすでに参加しています。
            </Typography>
          ) : null}
          <Typography variant="body2">{sharingDescription}</Typography>
          <Typography variant="body2">
            {switchDescription}
            {membershipDescription}
          </Typography>
        </Stack>
      </Box>
      <Divider />
      {needsGroupSwitch ? (
        <FormControlLabel
          control={
            <Checkbox
              checked={switchActiveGroup}
              disabled={isCompletingInvitation}
              onChange={(event) => onSwitchActiveGroupChange(event.target.checked)}
              sx={checkboxSx}
            />
          }
          label="表示するグループの切り替えに同意する"
          sx={{ alignItems: "flex-start", m: 0 }}
        />
      ) : null}
      <Button
        disabled={isCompletingInvitation || (needsGroupSwitch && !switchActiveGroup)}
        onClick={onAcceptInvitation}
        size="large"
        sx={actionButtonSx}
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
          slotProps={{ input: { sx: textFieldInputSx } }}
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
          slotProps={{ input: { sx: textFieldInputSx } }}
          value={lastName}
        />
        <Button
          disabled={isCompletingInvitation}
          size="large"
          sx={actionButtonSx}
          type="submit"
          variant="contained"
        >
          招待を完了する
        </Button>
      </Stack>
    </Box>
  );
}
