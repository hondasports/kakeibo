import { Box, Button, Divider, Link, Paper, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { CategorySettingsPanel } from "../components/CategorySettingsPanel";
import { GroupDangerZone, GroupSettingsPanel, GroupSettingsProvider } from "../../group-admin";
import { RECEIPT_CHAT_LAB_PATH, receiptChatLabEnabled } from "../../receipt-chat-lab";
import { QuietInteractionThemeProvider } from "../../ui";
import { WeekDaySettingsPanel } from "../components/WeekDaySettingsPanel";
import { MonthlyIncomeSettingsPanel } from "../components/MonthlyIncomeSettingsPanel";
import { RecurringRulesPanel } from "../components/RecurringRulesPanel";
import { LineLinkSettingsPanel } from "../components/LineLinkSettingsPanel";
import { MonthlyBudgetSettingsPanel } from "../components/MonthlyBudgetSettingsPanel";
import { NotificationSettingsPanel } from "../components/NotificationSettingsPanel";
import { SettingsSectionErrorBoundary } from "../components/SettingsSectionErrorBoundary";

export function SettingsPage() {
  return (
    <Box className="app-main">
      <Stack spacing={3.5}>
        <Box>
          <Typography component="h1" variant="h4">
            設定
          </Typography>
          <Typography sx={{ color: "text.secondary", mt: 0.75 }} variant="body2">
            グループやカテゴリ、週の設定を確認・管理します。
          </Typography>
          {receiptChatLabEnabled && (
            <Button
              component={RouterLink}
              to={RECEIPT_CHAT_LAB_PATH}
              variant="outlined"
              sx={{ mt: 1.5 }}
            >
              AIレシートチャットを試す
            </Button>
          )}
        </Box>

        <Paper className="settings-ledger" data-testid="settings-ledger" elevation={0}>
          <QuietInteractionThemeProvider>
            <GroupSettingsProvider>
              <Box
                aria-labelledby="settings-shared-heading"
                className="settings-ledger-group"
                component="section"
              >
                <Typography
                  className="settings-ledger-group-heading"
                  component="h2"
                  id="settings-shared-heading"
                  variant="h5"
                >
                  この家計簿
                </Typography>
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <GroupSettingsPanel defaultExpanded={false} />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <CategorySettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <RecurringRulesPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <MonthlyBudgetSettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
              </Box>
              <Divider />
              <Box
                aria-labelledby="settings-personal-heading"
                className="settings-ledger-group"
                component="section"
              >
                <Typography
                  className="settings-ledger-group-heading"
                  component="h2"
                  id="settings-personal-heading"
                  variant="h5"
                >
                  自分の設定
                </Typography>
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <WeekDaySettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <MonthlyIncomeSettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <NotificationSettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
                <Divider />
                <Box className="settings-ledger-section">
                  <SettingsSectionErrorBoundary>
                    <LineLinkSettingsPanel />
                  </SettingsSectionErrorBoundary>
                </Box>
              </Box>
              <Divider />
              <Box className="settings-ledger-section">
                <Typography variant="body2">
                  <Link component={RouterLink} to="/guide">
                    使い方を見る
                  </Link>
                </Typography>
              </Box>
              <Divider />
              <Box className="settings-ledger-section">
                <Typography component="h2" variant="h5">
                  データの書き出し
                </Typography>
                <Typography sx={{ color: "text.secondary", mt: 0.75 }} variant="body2">
                  支出・収入をCSVで書き出します。バックアップや他サービスへの移行に使えます。
                </Typography>
                <Button component={RouterLink} sx={{ mt: 1.5 }} to="/export" variant="outlined">
                  書き出し画面へ
                </Button>
              </Box>
              <Divider />
              <Box className="settings-ledger-section">
                <Typography component="h2" variant="h5">
                  アカウント
                </Typography>
                <Typography sx={{ color: "text.secondary", mt: 0.75 }} variant="body2">
                  Suzumemoのアカウントと、あなたのみが利用している家計データを削除します。
                </Typography>
                <Button
                  color="error"
                  component={RouterLink}
                  sx={{ mt: 1.5 }}
                  to="/settings/account/delete"
                  variant="outlined"
                >
                  アカウントを削除
                </Button>
              </Box>
              <Divider />
              <Box className="settings-ledger-section">
                <SettingsSectionErrorBoundary>
                  <GroupDangerZone />
                </SettingsSectionErrorBoundary>
              </Box>
            </GroupSettingsProvider>
          </QuietInteractionThemeProvider>
        </Paper>
      </Stack>
    </Box>
  );
}
