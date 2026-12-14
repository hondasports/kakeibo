import { Box, Stack, Typography } from "@mui/material";
import type { ProductUpdate } from "../../../../lib/domain/productUpdates";
import { designTokens } from "../../../designTokens";
import { formatJapaneseDate } from "../../../utils/date";
import { ProductUpdateItem } from "./ProductUpdateItem";

type ProductUpdateReleaseProps = {
  version: string;
  publishedAt: string;
  updates: ProductUpdate[];
};

export function ProductUpdateRelease({ version, publishedAt, updates }: ProductUpdateReleaseProps) {
  return (
    <Stack component="article" direction={{ xs: "column", md: "row" }} spacing={{ xs: 1.5, md: 3 }}>
      <Box sx={{ flex: { md: "0 0 168px" }, minWidth: 0 }}>
        <Typography component="h2" variant="h5">
          <Box component="span" sx={{ display: "block" }}>
            {formatJapaneseDate(publishedAt)}
          </Box>
          <Typography
            component="span"
            sx={{
              color: designTokens.color.text.secondary,
              display: "block",
              fontWeight: 700,
              mt: 0.25,
            }}
            variant="caption"
          >
            Version {version}
          </Typography>
        </Typography>
      </Box>
      <Box
        component="ul"
        role="list"
        sx={{
          flex: 1,
          listStyle: "none",
          m: 0,
          minWidth: 0,
          p: 0,
          "& > li + li": { mt: 2.5 },
        }}
      >
        {updates.map((update) => (
          <ProductUpdateItem key={update.id} update={update} />
        ))}
      </Box>
    </Stack>
  );
}
