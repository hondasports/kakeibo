import {
  Box,
  Chip,
  FormControlLabel,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { designTokens } from "../../../../designTokens";
import {
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
  SystemAdminSection,
} from "../../pages/SystemAdminPageFrame";
import type { PendingNotificationSettingChange } from "./useNotificationSettingChange";

type NotificationSettingRow = PendingNotificationSettingChange & {
  typeLabel: string;
  channelLabel: string;
};

type NotificationSettingsTableProps = {
  items: NotificationSettingRow[];
  saving: boolean;
  onOpenChange: (change: PendingNotificationSettingChange) => void;
};

function SettingSwitch({
  item,
  saving,
  onOpenChange,
}: {
  item: NotificationSettingRow;
  saving: boolean;
  onOpenChange: NotificationSettingsTableProps["onOpenChange"];
}) {
  return (
    <FormControlLabel
      control={
        <Switch
          checked={item.enabled}
          disabled={saving}
          onChange={(event) => onOpenChange({ ...item, enabled: event.target.checked })}
          slotProps={{
            input: { "aria-label": `${item.typeLabel}の${item.channelLabel}通知` },
          }}
        />
      }
      label={item.enabled ? "ON" : "OFF"}
      sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
    />
  );
}

function MandatoryChip({ mandatory }: { mandatory: boolean }) {
  return mandatory ? (
    <Chip color="warning" label="必須" size="small" variant="outlined" />
  ) : (
    <Chip label="任意" size="small" variant="outlined" />
  );
}

/** スマートフォン幅向けに、通知設定を縦積みの台帳行で表示する。 */
function NotificationSettingsList({ items, saving, onOpenChange }: NotificationSettingsTableProps) {
  return (
    <SystemAdminLedgerList label="通知設定一覧">
      {items.map((item) => (
        <SystemAdminLedgerRow key={`${item.type}:${item.channel}`}>
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: "center", justifyContent: "space-between" }}
          >
            <Box sx={{ minWidth: 0 }}>
              <SystemAdminLedgerRowHeading>
                {item.typeLabel}（{item.channelLabel}）
              </SystemAdminLedgerRowHeading>
              <Box sx={{ mt: 0.5 }}>
                <MandatoryChip mandatory={item.mandatory} />
              </Box>
            </Box>
            <Box sx={{ flexShrink: 0 }}>
              <SettingSwitch item={item} saving={saving} onOpenChange={onOpenChange} />
            </Box>
          </Stack>
        </SystemAdminLedgerRow>
      ))}
    </SystemAdminLedgerList>
  );
}

/** PC幅向けに、通知設定を表で表示する。 */
function NotificationSettingsDesktopTable({
  items,
  saving,
  onOpenChange,
}: NotificationSettingsTableProps) {
  return (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>通知種別</TableCell>
            <TableCell>チャネル</TableCell>
            <TableCell>分類</TableCell>
            <TableCell>状態</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={`${item.type}:${item.channel}`}>
              <TableCell>{item.typeLabel}</TableCell>
              <TableCell>{item.channelLabel}</TableCell>
              <TableCell>
                <MandatoryChip mandatory={item.mandatory} />
              </TableCell>
              <TableCell>
                <SettingSwitch item={item} saving={saving} onOpenChange={onOpenChange} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** 通知設定一覧とON/OFF操作を表示する。SP幅は縦積みのlist、PC幅は表で示す。 */
export function NotificationSettingsTable(props: NotificationSettingsTableProps) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  return (
    <SystemAdminSection title="通知設定一覧">
      {isDesktop ? (
        <NotificationSettingsDesktopTable {...props} />
      ) : (
        <NotificationSettingsList {...props} />
      )}
    </SystemAdminSection>
  );
}
