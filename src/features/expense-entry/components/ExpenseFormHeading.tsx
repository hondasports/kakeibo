import { Box, Typography } from "@mui/material";
import { CollapsibleHelp } from "../../ui";

interface ExpenseFormHeadingProps {
  isMultiMode: boolean;
}

export function ExpenseFormHeading({ isMultiMode }: ExpenseFormHeadingProps) {
  return (
    <Box>
      <Typography component="h2" variant="h5">
        入力
      </Typography>
      {!isMultiMode && (
        <CollapsibleHelp summary="入力のコツ">
          保存後も入力画面に留まり、金額などの入力欄が空に戻ります。続けて入力しても、そのまま離れてもかまいません。
        </CollapsibleHelp>
      )}
    </Box>
  );
}
