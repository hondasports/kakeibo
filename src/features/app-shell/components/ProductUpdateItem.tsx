import { Box, Stack, Typography } from "@mui/material";
import type { ProductUpdate } from "../../../../lib/domain/productUpdates";

type ProductUpdateItemProps = {
  update: ProductUpdate;
};

export function ProductUpdateItem({ update }: ProductUpdateItemProps) {
  return (
    <Stack spacing={1}>
      <Typography component="h3" variant="h6">
        {update.title}
      </Typography>
      <Typography variant="body1">{update.summary}</Typography>
      {update.items && update.items.length > 0 ? (
        <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
          {update.items.map((item, index) => (
            <Typography component="li" key={index} variant="body2">
              {item}
            </Typography>
          ))}
        </Box>
      ) : null}
    </Stack>
  );
}
