import { Box, Stack } from "@mui/material";
import { useExportCsv } from "./useExportCsv";
import { ExportFormCard, ExportPageHeading } from "./ExportPageSections";

export function ExportPage() {
  const exportCsv = useExportCsv();
  return (
    <Box className="app-main">
      <Stack spacing={3}>
        <ExportPageHeading />
        <ExportFormCard exportCsv={exportCsv} />
      </Stack>
    </Box>
  );
}
