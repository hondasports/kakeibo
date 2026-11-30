import { Box, Stack, Typography } from "@mui/material";
import type { ProductUpdate } from "../../../../lib/domain/productUpdates";
import { formatJapaneseDate } from "../../../utils/date";
import { ProductUpdateItem } from "./ProductUpdateItem";

type ProductUpdateReleaseProps = {
  version: string;
  publishedAt: string;
  updates: ProductUpdate[];
};

export function ProductUpdateRelease({ version, publishedAt, updates }: ProductUpdateReleaseProps) {
  return (
    <Stack component="article" spacing={2}>
      <Stack spacing={0.5}>
        <Typography component="h2" variant="h5">
          {formatJapaneseDate(publishedAt)}
        </Typography>
        <Typography color="text.secondary" variant="caption">
          Version {version}
        </Typography>
      </Stack>
      <Box
        component="ul"
        sx={{
          listStyleType: "disc",
          m: 0,
          pl: 2.5,
          "& > li + li": { mt: 2 },
          "& > li::marker": { color: "primary.main" },
        }}
      >
        {updates.map((update) => (
          <ProductUpdateItem key={update.id} update={update} />
        ))}
      </Box>
    </Stack>
  );
}
