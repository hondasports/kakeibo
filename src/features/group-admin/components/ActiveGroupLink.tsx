import { api } from "../../../../convex/_generated/api";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "convex/react";
import { Box, Link as MuiLink } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";

/** 複数グループ利用者に、利用中の家計簿名と選択画面への静かな導線を表示する。 */
export function ActiveGroupLink() {
  const groups = useQuery(api.groups.queries.listMyGroups);
  if (groups === undefined || groups.length < 2) return null;

  const activeGroup = groups.find((group) => group.isActive);
  if (!activeGroup) return null;

  const label = `家計簿：${activeGroup.name}`;

  return (
    <MuiLink
      aria-label={`${label}を切り替える`}
      component={RouterLink}
      sx={{
        alignItems: "center",
        color: "text.secondary",
        display: "inline-flex",
        flex: "0 1 auto",
        fontWeight: 700,
        maxWidth: 240,
        minHeight: designTokens.size.buttonMinHeightSp,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        textUnderlineOffset: "3px",
        whiteSpace: "nowrap",
        "&:hover": {
          color: "text.primary",
        },
        ...focusVisibleOutlineSx,
      }}
      to="/group/select"
      underline="always"
      variant="body2"
    >
      <Box
        component="span"
        sx={{
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Box>
    </MuiLink>
  );
}
