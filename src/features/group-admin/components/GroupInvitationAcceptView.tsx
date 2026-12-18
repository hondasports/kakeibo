import type { GroupInvitationPreview } from "../../../../lib/domain/groups/groupInvitation";
import type { FormEvent } from "react";
import { Alert, Box, Divider, Paper, Stack } from "@mui/material";
import {
  GroupInvitationAcceptHeader,
  GroupInvitationDetails,
  GroupInvitationPreviewLoading,
  GroupInvitationProfileForm,
  GroupInvitationProgress,
  InvitationAcceptBrand,
  InvitationAccountSwitchAction,
} from "./GroupInvitationAcceptSections";

type GroupInvitationAcceptViewProps = {
  invitation: GroupInvitationPreview | null;
  isPreviewLoading: boolean;
  needsGroupSwitch: boolean;
  switchActiveGroup: boolean;
  onSwitchActiveGroupChange: (value: boolean) => void;
  onAcceptInvitation: () => void;
  error: string;
  firstName: string;
  firstNameError: string;
  isCompletingInvitation: boolean;
  lastName: string;
  lastNameError: string;
  missingProfileFields: string[];
  needsProfileDetails: boolean;
  needsAccountSwitch: boolean;
  onAccountSwitch: () => void;
  onFirstNameChange: (value: string) => void;
  onLastNameChange: (value: string) => void;
  onProfileDetailsSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** 招待確認・アカウント切替・姓名入力の各状態を組み立てる。 */
export function GroupInvitationAcceptView({
  invitation,
  isPreviewLoading,
  needsGroupSwitch,
  switchActiveGroup,
  onSwitchActiveGroupChange,
  onAcceptInvitation,
  error,
  firstName,
  firstNameError,
  isCompletingInvitation,
  lastName,
  lastNameError,
  missingProfileFields,
  needsProfileDetails,
  needsAccountSwitch,
  onAccountSwitch,
  onFirstNameChange,
  onLastNameChange,
  onProfileDetailsSubmit,
}: GroupInvitationAcceptViewProps) {
  return (
    <Box className="auth-screen">
      <Paper className="auth-panel paper-panel" elevation={0}>
        <Stack spacing={3} sx={{ textAlign: "left", width: "100%" }}>
          <InvitationAcceptBrand />
          <GroupInvitationAcceptHeader
            needsAccountSwitch={needsAccountSwitch}
            needsProfileDetails={needsProfileDetails}
          />
          {isCompletingInvitation ? (
            <GroupInvitationProgress label="招待を処理中" message="招待を処理しています。" />
          ) : null}
          <Box id="clerk-captcha" sx={{ minHeight: 1, maxWidth: "100%" }} />
          <Divider />
          {!needsAccountSwitch && !needsProfileDetails && !invitation && isPreviewLoading ? (
            <GroupInvitationPreviewLoading />
          ) : null}
          {needsAccountSwitch ? (
            <InvitationAccountSwitchAction
              isCompletingInvitation={isCompletingInvitation}
              layout="form"
              onAccountSwitch={onAccountSwitch}
            />
          ) : null}
          {invitation ? (
            <GroupInvitationDetails
              invitation={invitation}
              needsGroupSwitch={needsGroupSwitch}
              switchActiveGroup={switchActiveGroup}
              isCompletingInvitation={isCompletingInvitation}
              onSwitchActiveGroupChange={onSwitchActiveGroupChange}
              onAcceptInvitation={onAcceptInvitation}
            />
          ) : null}
          {needsProfileDetails ? (
            <GroupInvitationProfileForm
              firstName={firstName}
              firstNameError={firstNameError}
              isCompletingInvitation={isCompletingInvitation}
              lastName={lastName}
              lastNameError={lastNameError}
              missingProfileFields={missingProfileFields}
              onFirstNameChange={onFirstNameChange}
              onLastNameChange={onLastNameChange}
              onProfileDetailsSubmit={onProfileDetailsSubmit}
            />
          ) : null}
          {error ? (
            <Alert severity="error" variant="outlined" sx={{ width: "100%" }}>
              {error}
            </Alert>
          ) : null}
        </Stack>
      </Paper>
    </Box>
  );
}
