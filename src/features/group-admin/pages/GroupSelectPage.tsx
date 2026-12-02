import { Navigate, useNavigate } from "react-router-dom";
import { Alert, Box, Paper, Stack } from "@mui/material";
import { useGroupMembership } from "../hooks/useGroupMembership";
import { SuzumemoLoadingState } from "../../ui";
import { useGroupSelection } from "./useGroupSelection";
import {
  GroupCreateSection,
  GroupSelectDescription,
  SelectableGroupList,
  type SelectableGroup,
} from "./GroupSelectSections";

export function GroupSelectPage() {
  const navigate = useNavigate();
  const { groups, hasGroups, isLoading } = useGroupMembership();
  const { handleSelect, selectError, selectingGroupId } = useGroupSelection(navigate);

  if (isLoading) {
    return (
      <SuzumemoLoadingState
        label="所属グループを確認中"
        message="所属グループを確認しています。"
        variant="fullscreen"
      />
    );
  }

  if (!hasGroups) {
    return <Navigate to="/group/setup" replace />;
  }

  const typedGroups = (groups ?? []) as SelectableGroup[];

  return (
    <Box className="auth-screen">
      <Paper className="auth-panel paper-panel" elevation={0}>
        <Stack spacing={3}>
          <GroupSelectDescription />
          {selectError ? (
            <Alert severity="error" variant="outlined">
              {selectError}
            </Alert>
          ) : null}
          <SelectableGroupList
            groups={typedGroups}
            selectingGroupId={selectingGroupId}
            onSelect={(groupId) => void handleSelect(groupId)}
          />
          <GroupCreateSection onCreate={() => navigate("/group/setup")} />
        </Stack>
      </Paper>
    </Box>
  );
}
