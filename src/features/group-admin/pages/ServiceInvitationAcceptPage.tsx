import { Alert, Box, Button, LinearProgress, Paper, Stack, Typography } from "@mui/material";
import { useReducedMotion } from "framer-motion";
import { FirstRunSteps } from "../../first-run";
import { GroupInvitationProfileForm } from "../components/GroupInvitationAcceptSections";
import { useServiceInvitationAccept } from "../hooks/useServiceInvitationAccept";

const focusVisibleSx = {
  "&.Mui-focusVisible, &:focus-visible": {
    outline: "2px solid",
    outlineColor: "primary.main",
    outlineOffset: "2px",
  },
} as const;

function ServiceInvitationBrand() {
  return (
    <Box
      alt="Suzumemo スズメモ"
      component="img"
      src="/suzumemo-logo-lockup.svg"
      sx={{ display: "block", height: "auto", mx: "auto", width: "min(220px, 72vw)" }}
    />
  );
}

function ServiceInvitationProcessing({
  isCompletingInvitation,
}: {
  isCompletingInvitation: boolean;
}) {
  const shouldReduceMotion = useReducedMotion() ?? false;

  if (!isCompletingInvitation) {
    return null;
  }

  return (
    <Box aria-atomic="true" role="status" sx={{ width: "100%" }}>
      <Typography sx={{ fontWeight: 700 }} variant="body2">
        招待を処理しています。しばらくお待ちください。
      </Typography>
      {!shouldReduceMotion ? <LinearProgress aria-label="招待を処理中" sx={{ mt: 1 }} /> : null}
    </Box>
  );
}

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
        <Stack spacing={3} sx={{ alignItems: "center", textAlign: "center" }}>
          <ServiceInvitationBrand />
          <Box>
            <Typography component="h1" sx={{ fontWeight: 700 }} variant="h4">
              {heading}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
              {description}
            </Typography>
          </Box>
          <Box>
            <Typography color="text.secondary" component="p" sx={{ mb: 0.5 }} variant="caption">
              はじめての方は、次の3つで記録を始められます
            </Typography>
            <FirstRunSteps current={1} />
          </Box>
          <Box id="clerk-captcha" sx={{ minHeight: 1 }} />
          <ServiceInvitationProcessing isCompletingInvitation={accept.isCompletingInvitation} />
          {!accept.hasTicket ? (
            <Alert severity="error" sx={{ width: "100%" }} variant="outlined">
              招待リンクが見つかりませんでした。招待メールのリンクを開き直してください。
            </Alert>
          ) : null}
          {accept.needsAccountSwitch ? (
            <Button
              disabled={accept.isCompletingInvitation}
              disableRipple
              onClick={accept.handleAccountSwitch}
              size="large"
              sx={{ width: { xs: "100%", sm: "auto" }, ...focusVisibleSx }}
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
