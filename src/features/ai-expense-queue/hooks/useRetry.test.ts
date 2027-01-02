import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Doc } from "../../../../convex/_generated/dataModel";
import "../components/AiExpenseQueuePanelTestMocks";
import { analyzeImageJobMock, retryImageJobMock } from "../components/AiExpenseQueuePanelTestMocks";
import { createConvexClientError } from "../../../test/convexClientError";
import { useRetry } from "./useRetry";

const savedJob = {
  _id: "saved-job",
  batchId: "saved-batch",
  draftId: "saved-draft",
  status: "failed",
} as Doc<"receiptAnalysisImageJobs">;

describe("セッション外の下書きの再解析", () => {
  it("実際に再解析するバッチを追跡し、再解析後の下書きにも画像を紐づける", async () => {
    const { result } = renderHook(() =>
      useRetry({
        pendingImageDataUrls: new Map([["saved-job", "data:image/png;base64,retry"]]),
        setPendingImageDataUrls: vi.fn(),
      }),
    );
    await act(async () => result.current.handleReanalyze("saved-draft", [savedJob]));
    expect(retryImageJobMock).toHaveBeenCalledWith({ jobId: "saved-job" });
    expect(analyzeImageJobMock).toHaveBeenCalledWith({
      jobId: "saved-job",
      imageDataUrl: "data:image/png;base64,retry",
    });
    expect(result.current.retryBatchIds).toEqual(["saved-batch"]);
  });

  it("画像を選び直す前はバッチの追跡を増やさない", async () => {
    const { result } = renderHook(() =>
      useRetry({ pendingImageDataUrls: new Map(), setPendingImageDataUrls: vi.fn() }),
    );
    await act(async () => result.current.handleRetry("saved-draft", [savedJob]));
    expect(result.current.retryBatchIds).toEqual([]);
    expect(retryImageJobMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "受付を断られた理由は、そのまま表示する",
      retryImageJobMock,
      "グループで同時に処理できる画像は100枚までです。処理が終わってから再度お試しください",
      "グループで同時に処理できる画像は100枚までです。処理が終わってから再度お試しください",
    ],
    [
      "解析の失敗は、外部APIの内部情報を出さず既定文言にする",
      analyzeImageJobMock,
      "[receipt_extraction:timeout] OpenAI API への接続がタイムアウトしました",
      "再試行に失敗しました",
    ],
  ])("%s", async (_name, failingMock, serverMessage, shown) => {
    failingMock.mockRejectedValueOnce(createConvexClientError(serverMessage));
    const { result } = renderHook(() =>
      useRetry({
        pendingImageDataUrls: new Map([["saved-job", "data:image/png;base64,retry"]]),
        setPendingImageDataUrls: vi.fn(),
      }),
    );
    await act(async () => result.current.handleReanalyze("saved-draft", [savedJob]));
    expect(result.current.retryError).toBe(shown);
    expect(result.current.retryingItemId).toBeNull();
  });
});
