import {
  Box,
  Button,
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { SystemAdminSection } from "../pages/SystemAdminPageFrame";
import type { SystemAdminAuditAction, SystemAdminAuditGroupRelation } from "../types";
import { actionOptions, groupRelationOptions } from "../hooks/useSystemAdminAuditLog";

const filterRowSx = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-start",
  gap: 2,
} as const;

const filterFieldSx = { flex: "1 1 200px", minWidth: 0 } as const;

type AuditLogFiltersProps = {
  action: SystemAdminAuditAction | "";
  actor: string;
  target: string;
  groupId: string;
  groupRelation: SystemAdminAuditGroupRelation;
  fromDate: string;
  toDate: string;
  hasFilter: boolean;
  dateRangeInvalid: boolean;
  actorInvalid: boolean;
  targetInvalid: boolean;
  groupIdInvalid: boolean;
  onActionChange: (action: SystemAdminAuditAction | "") => void;
  onActorChange: (actor: string) => void;
  onTargetChange: (target: string) => void;
  onGroupIdChange: (groupId: string) => void;
  onGroupRelationChange: (relation: SystemAdminAuditGroupRelation) => void;
  onFromDateChange: (date: string) => void;
  onToDateChange: (date: string) => void;
  onApply: () => void;
  onClear: () => void;
};

export function AuditLogFilters({
  action,
  actor,
  target,
  groupId,
  groupRelation,
  fromDate,
  toDate,
  hasFilter,
  dateRangeInvalid,
  actorInvalid,
  targetInvalid,
  groupIdInvalid,
  onActionChange,
  onActorChange,
  onTargetChange,
  onGroupIdChange,
  onGroupRelationChange,
  onFromDateChange,
  onToDateChange,
  onApply,
  onClear,
}: AuditLogFiltersProps) {
  const dateError = "開始日が終了日より後になっています";
  return (
    <SystemAdminSection title="絞り込み条件">
      <Stack spacing={2}>
        <Box sx={filterRowSx}>
          <TextField
            error={dateRangeInvalid}
            helperText={dateRangeInvalid ? dateError : undefined}
            slotProps={{ inputLabel: { shrink: true } }}
            label="開始日"
            onChange={(event) => onFromDateChange(event.target.value)}
            sx={filterFieldSx}
            type="date"
            value={fromDate}
          />
          <TextField
            error={dateRangeInvalid}
            helperText={dateRangeInvalid ? dateError : undefined}
            slotProps={{ inputLabel: { shrink: true } }}
            label="終了日"
            onChange={(event) => onToDateChange(event.target.value)}
            sx={filterFieldSx}
            type="date"
            value={toDate}
          />
          <FormControl size="small" sx={filterFieldSx}>
            <InputLabel id="system-admin-audit-action-label">操作</InputLabel>
            <Select
              label="操作"
              labelId="system-admin-audit-action-label"
              value={action}
              onChange={(event) =>
                onActionChange(event.target.value as SystemAdminAuditAction | "")
              }
            >
              {actionOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
        <Box sx={filterRowSx}>
          <TextField
            error={actorInvalid}
            helperText={
              actorInvalid
                ? "IDの形式が正しくありません"
                : "操作を行ったユーザーの userId（完全一致）"
            }
            label="操作者の userId"
            onChange={(event) => onActorChange(event.target.value)}
            sx={filterFieldSx}
            value={actor}
          />
          <TextField
            error={targetInvalid}
            helperText={
              targetInvalid
                ? "IDの形式が正しくありません"
                : "操作対象のユーザーの userId（完全一致）"
            }
            label="対象の userId"
            onChange={(event) => onTargetChange(event.target.value)}
            sx={filterFieldSx}
            value={target}
          />
          <TextField
            error={groupIdInvalid}
            helperText={
              groupIdInvalid
                ? "IDの形式が正しくありません"
                : "このグループが関係する操作を絞り込みます"
            }
            label="対象グループの groupId"
            onChange={(event) => onGroupIdChange(event.target.value)}
            sx={filterFieldSx}
            value={groupId}
          />
          <FormControl disabled={!groupId.trim()} size="small" sx={filterFieldSx}>
            <InputLabel id="system-admin-audit-group-relation-label">
              対象グループとの関係
            </InputLabel>
            <Select
              label="対象グループとの関係"
              labelId="system-admin-audit-group-relation-label"
              value={groupRelation}
              onChange={(event) =>
                onGroupRelationChange(event.target.value as SystemAdminAuditGroupRelation)
              }
            >
              {groupRelationOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>
              「直接操作の対象」はグループ自体への操作（閲覧・削除再開・role変更など）だけです。所属の追加・移動・解除は「操作元」「操作先」で絞り込んでください
            </FormHelperText>
          </FormControl>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Button
            disabled={dateRangeInvalid || actorInvalid || targetInvalid || groupIdInvalid}
            onClick={onApply}
            variant="contained"
          >
            絞り込む
          </Button>
          {hasFilter ? <Button onClick={onClear}>条件をクリア</Button> : null}
        </Stack>
        <Typography sx={{ color: "text.secondary" }} variant="caption">
          開始日・終了日はJSTの 0:00〜23:59 で判定し、両端を含みます。
          条件の変更は「絞り込む」を押した時点で反映されます。
        </Typography>
      </Stack>
    </SystemAdminSection>
  );
}
