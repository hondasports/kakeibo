import { Button, List, ListItem, ListItemText, Stack, Typography } from "@mui/material";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { ENTRY_KIND_LABELS } from "../../../../lib/domain/common/entryKind";
import { formatYen } from "../../../../lib/domain/common/currency";
import { recurringRuleScheduleLabel } from "../../expense-entry";
import { RECURRING_ENTRY_LABEL } from "../../../../lib/domain/recurringRules/recurringCopy";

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
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        読み込んでいます…
      </Typography>
    );
  }
  if (rules.length === 0) {
    return (
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {RECURRING_ENTRY_LABEL}はまだありません。
      </Typography>
    );
  }
  return (
    <List className="recurring-rule-list" disablePadding>
      {rules.map((rule) => (
        <ListItem className="recurring-rule-item" disableGutters key={rule._id}>
          <ListItemText
            primary={`${ENTRY_KIND_LABELS[rule.kind]}・${rule.title}・${formatYen(rule.amountYen)}`}
            secondary={`${recurringRuleScheduleLabel(rule)}${rule.active ? "" : "（停止中）"}`}
          />
          <Stack className="recurring-rule-actions" direction="row" spacing={1}>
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
        </ListItem>
      ))}
    </List>
  );
}
