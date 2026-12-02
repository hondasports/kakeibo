import {
  Chip,
  FormControlLabel,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import type { PendingNotificationSettingChange } from "./useNotificationSettingChange";

type NotificationSettingRow = PendingNotificationSettingChange & {
  typeLabel: string;
  channelLabel: string;
};

/** 通知設定一覧とON/OFF操作を表示する。 */
export function NotificationSettingsTable({
  items,
  saving,
  onOpenChange,
}: {
  items: NotificationSettingRow[];
  saving: boolean;
  onOpenChange: (change: PendingNotificationSettingChange) => void;
}) {
  return (
    <TableContainer component={Paper} variant="outlined">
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
                {item.mandatory ? (
                  <Chip color="warning" label="必須" size="small" variant="outlined" />
                ) : (
                  <Chip label="任意" size="small" variant="outlined" />
                )}
              </TableCell>
              <TableCell>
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
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
