import { Button, List, ListItem, ListItemText, Stack, Typography } from "@mui/material";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { ENTRY_KIND_LABELS } from "../../../../lib/domain/common/entryKind";
import { formatYen } from "../../../../lib/domain/common/currency";
import { recurringRuleScheduleLabel } from "../../expense-entry";

/** 定期定義の一覧と編集・停止操作を表示する。 */
export function RecurringRuleList({
  rules,
  onEdit,
  onToggleActive,
}: {
  rules: Doc<"recurringEntryRules">[] | undefined;
  onEdit: (rule: Doc<"recurringEntryRules">) => void;
  onToggleActive: (rule: Doc<"recurringEntryRules">) => void;
}) {
  if (rules === undefined) {
    return (
      <Typography color="text.secondary" variant="body2">
        読み込んでいます…
      </Typography>
    );
  }
  if (rules.length === 0) {
    return (
      <Typography color="text.secondary" variant="body2">
        定期定義はまだありません。
      </Typography>
    );
  }
  return (
    <List disablePadding>
      {rules.map((rule) => (
        <ListItem
          disableGutters
          key={rule._id}
          secondaryAction={
            <Stack direction="row" spacing={1}>
              <Button onClick={() => onEdit(rule)} size="small">
                編集
              </Button>
              <Button
                color={rule.active ? "warning" : "primary"}
                onClick={() => onToggleActive(rule)}
                size="small"
              >
                {rule.active ? "停止" : "再開"}
              </Button>
            </Stack>
          }
        >
          <ListItemText
            primary={`${ENTRY_KIND_LABELS[rule.kind]}・${rule.title}・${formatYen(rule.amountYen)}`}
            secondary={`${recurringRuleScheduleLabel(rule)}${rule.active ? "" : "（停止中）"}`}
          />
        </ListItem>
      ))}
    </List>
  );
}
