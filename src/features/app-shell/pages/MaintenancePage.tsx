import { Stack, Typography } from "@mui/material";
import { PublicStatusPage } from "../components/PublicStatusPage";
import { getMaintenanceInfo } from "../lib/maintenanceMode";

export function MaintenancePage() {
  const handleReload = () => {
    window.location.reload();
  };

  const info = getMaintenanceInfo();
  const infoLines = [
    info.period ? `期間: ${info.period}` : null,
    info.reason ? `理由: ${info.reason}` : null,
    info.eta ? `復旧見込み: ${info.eta}` : null,
  ].filter((line): line is string => line !== null);

  return (
    <PublicStatusPage
      description="Suzumemo を安心して使えるように、ただいま整えています。しばらく時間をおいてから、もう一度お試しください。"
      label="メンテナンス中"
      primaryAction={{ label: "再読み込み", onClick: handleReload }}
      title="ただいまメンテナンス中です"
    >
      {infoLines.length > 0 ? (
        <Stack spacing={0.5} sx={{ textAlign: "center" }}>
          {infoLines.map((line) => (
            <Typography sx={{ color: "text.secondary" }} key={line} variant="body2">
              {line}
            </Typography>
          ))}
        </Stack>
      ) : null}
    </PublicStatusPage>
  );
}
