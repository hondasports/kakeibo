import { Box, Button, Divider, Paper, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { CategorySettingsPanel } from "../components/CategorySettingsPanel";
import { GroupDangerZone, GroupSettingsPanel, GroupSettingsProvider } from "../../group-admin";
import { WeekDaySettingsPanel } from "../components/WeekDaySettingsPanel";
import { MonthlyIncomeSettingsPanel } from "../components/MonthlyIncomeSettingsPanel";
import { RecurringRulesPanel } from "../components/RecurringRulesPanel";
import { LineLinkSettingsPanel } from "../components/LineLinkSettingsPanel";
import { MonthlyBudgetSettingsPanel } from "../components/MonthlyBudgetSettingsPanel";
import { NotificationSettingsPanel } from "../components/NotificationSettingsPanel";
import { SettingsSectionErrorBoundary } from "../components/SettingsSectionErrorBoundary";
import { SettingsLedgerThemeProvider } from "../components/SettingsLedgerThemeProvider";

export function SettingsPage() {
  return (
    <Box className="app-main">
      <Stack spacing={3.5}>
        <Box>
          <Typography component="h1" variant="h5">
            設定
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
            グループやカテゴリ、週の設定を確認・管理します。
          </Typography>
        </Box>

        <Paper className="settings-ledger" data-testid="settings-ledger" elevation={0}>
          <SettingsLedgerThemeProvider>
            <GroupSettingsProvider>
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
                  <WeekDaySettingsPanel />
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
              <Divider />
              <Box className="settings-ledger-section">
                <Typography component="h2" variant="h5">
                  データの書き出し
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
                  支出・収入をCSVで書き出します。バックアップや他サービスへの移行に使えます。
                </Typography>
                <Button component={RouterLink} sx={{ mt: 1.5 }} to="/export" variant="outlined">
                  書き出し画面へ
                </Button>
              </Box>
              <Divider />
              <Box className="settings-ledger-section settings-ledger-section--danger">
                <Typography component="h2" variant="h5">
                  アカウント
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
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
              <Box className="settings-ledger-section settings-ledger-section--danger">
                <SettingsSectionErrorBoundary>
                  <GroupDangerZone />
                </SettingsSectionErrorBoundary>
              </Box>
            </GroupSettingsProvider>
          </SettingsLedgerThemeProvider>
        </Paper>
      </Stack>
    </Box>
  );
}
