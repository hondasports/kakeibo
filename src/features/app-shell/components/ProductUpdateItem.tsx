import { Box, Typography } from "@mui/material";
import type { ProductUpdate } from "../../../../lib/domain/productUpdates";
import { designTokens } from "../../../designTokens";

type ProductUpdateItemProps = {
  update: ProductUpdate;
};

export function ProductUpdateItem({ update }: ProductUpdateItemProps) {
  return (
    <Box component="li">
      <Typography component="h3" variant="h6">
        {update.title}
      </Typography>
      <Typography sx={{ color: designTokens.color.text.secondary, mt: 0.75 }} variant="body2">
        {update.summary}
      </Typography>
      {update.items && update.items.length > 0 ? (
        <Box
          component="ul"
          sx={{
            color: designTokens.color.text.secondary,
            listStyleType: "circle",
            m: 0,
            mt: 0.75,
            pl: 2.25,
            "& > li + li": { mt: 0.25 },
          }}
        >
          {update.items.map((item, index) => (
            <Typography component="li" key={index} variant="body2">
              {item}
            </Typography>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}
