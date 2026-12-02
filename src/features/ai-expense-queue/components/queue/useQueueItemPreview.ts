import { useState } from "react";

/** 画像プレビューの開閉と画像URLごとの読込失敗状態を管理する。 */
export function useQueueItemPreview(previewImageDataUrl?: string) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [prevImageUrl, setPrevImageUrl] = useState(previewImageDataUrl);
  if (prevImageUrl !== previewImageDataUrl) {
    setPrevImageUrl(previewImageDataUrl);
    setImageLoadFailed(false);
    setPreviewOpen(false);
  }

  return {
    previewOpen,
    setPreviewOpen,
    imageLoadFailed,
    markImageLoadFailed: () => setImageLoadFailed(true),
    canPreview: Boolean(previewImageDataUrl) && !imageLoadFailed,
  };
}
