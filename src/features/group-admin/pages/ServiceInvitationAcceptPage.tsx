import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { GroupInvitationProfileForm } from "../components/GroupInvitationAcceptSections";
import { useServiceInvitationAccept } from "../hooks/useServiceInvitationAccept";

/** 管理者から招待された人が、招待メールのリンクから登録する画面。登録後は /group/setup へ進む。 */
export function ServiceInvitationAcceptPage() {
  const accept = useServiceInvitationAccept();

  const heading = accept.needsAccountSwitch
    ? "招待先のアカウントで続ける"
    : accept.needsProfileDetails
      ? "招待を完了する"
      : "Suzumemoへのご招待";
  const description = accept.needsAccountSwitch
    ? "招待先のアカウントで続けるには、現在のアカウントからサインアウトしてください。"
    : accept.needsProfileDetails
      ? "登録を完了するため、名前を入力してください。"
      : accept.hasTicket
        ? "招待を確認しています。自動で登録画面へ進みます。"
        : "招待メールのリンクから開いてください。";

  return (
    <Box className="auth-screen">
      <Paper className="auth-panel paper-panel" elevation={0}>
        <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center" }}>
          {accept.isCompletingInvitation ? <CircularProgress aria-label="招待を処理中" /> : null}
          <Box>
            <Typography component="h1" variant="h5">
              {heading}
            </Typography>
            <Typography color="text.secondary" variant="body2">
              {description}
            </Typography>
          </Box>
          <Box id="clerk-captcha" sx={{ minHeight: 1 }} />
          {!accept.hasTicket ? (
            <Alert severity="error" sx={{ width: "100%" }} variant="outlined">
              招待リンクが見つかりませんでした。招待メールのリンクを開き直してください。
            </Alert>
          ) : null}
          {accept.needsAccountSwitch ? (
            <Button
              disabled={accept.isCompletingInvitation}
              onClick={accept.handleAccountSwitch}
              size="large"
              variant="contained"
            >
              アカウントを切り替える
            </Button>
          ) : null}
          {accept.needsProfileDetails ? (
            <GroupInvitationProfileForm
              firstName={accept.firstName}
              firstNameError={accept.firstNameError}
              isCompletingInvitation={accept.isCompletingInvitation}
              lastName={accept.lastName}
              lastNameError={accept.lastNameError}
              missingProfileFields={accept.missingProfileFields}
              onFirstNameChange={accept.setFirstName}
              onLastNameChange={accept.setLastName}
              onProfileDetailsSubmit={accept.handleProfileDetailsSubmit}
            />
          ) : null}
          {accept.error ? (
            <Alert severity="error" sx={{ width: "100%" }} variant="outlined">
              {accept.error}
            </Alert>
          ) : null}
        </Stack>
      </Paper>
    </Box>
  );
}
