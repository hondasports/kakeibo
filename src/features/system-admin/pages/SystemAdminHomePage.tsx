import { Link as RouterLink } from "react-router-dom";
import { Link, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import {
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminPageFrame,
  SystemAdminSection,
} from "./SystemAdminPageFrame";

const adminLinks = [
  {
    description: "表示名、メールアドレス、userIdから対象ユーザーを探します。",
    label: "ユーザーを検索",
    to: "/admin/users",
  },
  {
    description: "家計内容を見ずに、失敗したグループ削除ジョブを監視・再開します。",
    label: "グループ削除ジョブ",
    to: "/admin/group-deletion",
  },
  {
    description: "グループ名またはgroupIdから対象グループを探します。",
    label: "グループを検索",
    to: "/admin/groups",
  },
  {
    description: "管理者の付与・再付与・剥奪と状態を管理します。",
    label: "システム管理者を管理",
    to: "/admin/system-admins",
  },
  {
    description: "通知種別・チャネルごとの全体配信設定を変更します。",
    label: "通知設定",
    to: "/admin/notifications",
  },
  {
    description: "管理コンソールの操作履歴を期間・操作・対象で絞り込みます。",
    label: "監査ログを確認",
    to: "/admin/audit-logs",
  },
];

export function SystemAdminHomePage() {
  return (
    <SystemAdminPageFrame
      description="対象を検索して、所属・ロール・招待状態などの管理情報を確認します。"
      title="管理トップ"
    >
      <SystemAdminSection title="管理メニュー">
        <SystemAdminLedgerList label="管理メニュー">
          {adminLinks.map((item) => (
            <SystemAdminLedgerRow key={item.to}>
              <Typography component="h4" variant="h6">
                <Link
                  color="primary.dark"
                  component={RouterLink}
                  sx={{
                    alignItems: "center",
                    borderRadius: 1,
                    display: "inline-flex",
                    fontWeight: 700,
                    minHeight: { xs: designTokens.size.buttonMinHeightSp, md: 0 },
                    textUnderlineOffset: 4,
                    "&:focus-visible": {
                      outline: "2px solid",
                      outlineColor: "primary.main",
                      outlineOffset: 2,
                    },
                  }}
                  to={item.to}
                >
                  {item.label}
                </Link>
              </Typography>
              <Typography color="text.secondary" variant="body2">
                {item.description}
              </Typography>
            </SystemAdminLedgerRow>
          ))}
        </SystemAdminLedgerList>
      </SystemAdminSection>
      <Typography color="text.secondary" variant="body2">
        家計データは表示されません。管理操作はすべて監査ログに記録されます。
      </Typography>
    </SystemAdminPageFrame>
  );
}
