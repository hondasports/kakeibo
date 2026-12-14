import { PublicStatusPage } from "../components/PublicStatusPage";

export function NotFoundPage() {
  return (
    <PublicStatusPage
      description="URLが変わったか、ページが移動した可能性があります。ホームからもう一度探してみてください。"
      label="404 Not Found"
      primaryAction={{ label: "ホームへ戻る", href: "/" }}
      title="お探しのページは見つかりませんでした"
    />
  );
}
