import { Divider, Stack, Typography } from "@mui/material";
import type { ProductUpdate } from "../../../../lib/domain/productUpdates";
import { designTokens } from "../../../designTokens";
import { ProductUpdateRelease } from "./ProductUpdateRelease";

type ProductUpdateListProps = {
  productUpdates: ProductUpdate[];
};

type Release = {
  version: string;
  publishedAt: string;
  updates: ProductUpdate[];
};

function groupByVersion(productUpdates: ProductUpdate[]): Release[] {
  const releases = new Map<string, Release>();
  for (const update of productUpdates) {
    const release = releases.get(update.version);
    if (release) {
      release.updates.push(update);
    } else {
      releases.set(update.version, {
        version: update.version,
        publishedAt: update.publishedAt,
        updates: [update],
      });
    }
  }
  return [...releases.values()];
}

export function ProductUpdateList({ productUpdates }: ProductUpdateListProps) {
  if (productUpdates.length === 0) {
    return (
      <Stack spacing={0.75}>
        <Typography sx={{ fontWeight: 700 }} variant="body1">
          まだ公開された更新履歴はありません。
        </Typography>
        <Typography sx={{ color: designTokens.color.text.secondary }} variant="body2">
          今後の新機能や改善内容はこちらでお知らせします。
        </Typography>
      </Stack>
    );
  }

  // 掲載日(publishedAt)の降順はここで保証する（生成済みJSONの配列順には依存しない）
  const sortedReleases = groupByVersion(productUpdates).sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt),
  );

  return (
    <Stack divider={<Divider />} spacing={{ xs: 3, md: 4 }}>
      {sortedReleases.map((release) => (
        <ProductUpdateRelease
          key={release.version}
          publishedAt={release.publishedAt}
          updates={release.updates}
          version={release.version}
        />
      ))}
    </Stack>
  );
}
