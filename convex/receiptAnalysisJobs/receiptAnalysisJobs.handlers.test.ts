import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { createReceiptAnalysisStore } from "../../lib/convex/receiptAnalysisJobs/convexReceiptAnalysisStore";
import { MAX_RECEIPT_ANALYSIS_BATCH_FILES } from "../../lib/domain/receiptAnalysisJobs/rules";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  deleteReceiptAnalysisDataByUserBatchHandler,
  finalizeAnalysisAttemptHandler,
  recomputeBatchProgressHandler,
  getBatchByIdHandler,
  getJobByIdHandler,
  recoverStaleReceiptAnalysisJobsHandler,
  scheduleAiReviewNotificationIfNeeded,
  updateJobStatusHandler,
} from "./internal";
import { cancelImageJobHandler, createBatchHandler, retryImageJobHandler } from "./mutations";
import { listJobsByBatchHandler } from "./queries";
import {
  GROUP_ID,
  createIdentity,
  createInternalCtx,
  createMutationCtx,
  createQueryCtx,
} from "./testHelpers";
import { createTestGroupDoc } from "../testUtils/common";

describe("createBatchHandler", () => {
  it("未認証ユーザーは実行できない", async () => {
    const ctx = createMutationCtx(null);
    await expect(createBatchHandler(ctx, { fileNames: ["a.png"] })).rejects.toThrow(ConvexError);
  });

  it("空の fileNames は拒否する", async () => {
    const ctx = createMutationCtx(createIdentity());
    await expect(createBatchHandler(ctx, { fileNames: [] })).rejects.toThrow(ConvexError);
  });

  it("batch と jobs を作成する", async () => {
    const identity = createIdentity();
    const ctx = createMutationCtx(identity, {
      docs: {
        "new-batch-id": { _id: "new-batch-id", groupId: GROUP_ID },
        "new-job-id-0": { _id: "new-job-id-0", groupId: GROUP_ID },
        "new-job-id-1": { _id: "new-job-id-1", groupId: GROUP_ID },
      },
    });
    const result = await createBatchHandler(ctx, { fileNames: ["a.png", "b.png"] });
    expect(result.batch).toBeTruthy();
    expect(result.jobs).toHaveLength(2);
    expect(ctx.db.insert).toHaveBeenCalledTimes(3); // batch + 2 jobs
    expect(ctx.db.insert).toHaveBeenNthCalledWith(
      1,
      "receiptAnalysisBatches",
      expect.objectContaining({ createdByUserId: identity.tokenIdentifier }),
    );
  });

  it("上限10件の fileNames は batch と jobs を全件作成する", async () => {
    const insertedIds = [
      "new-batch-id",
      ...Array.from(
        { length: MAX_RECEIPT_ANALYSIS_BATCH_FILES },
        (_, index) => `new-job-id-${index}`,
      ),
    ];
    const docs = Object.fromEntries(insertedIds.map((id) => [id, { _id: id, groupId: GROUP_ID }]));
    const ctx = createMutationCtx(createIdentity(), { insertedIds, docs });

    const result = await createBatchHandler(ctx, {
      fileNames: Array.from(
        { length: MAX_RECEIPT_ANALYSIS_BATCH_FILES },
        (_, index) => `receipt-${index}.png`,
      ),
    });

    expect(result.jobs).toHaveLength(MAX_RECEIPT_ANALYSIS_BATCH_FILES);
    expect(ctx.db.insert).toHaveBeenCalledTimes(MAX_RECEIPT_ANALYSIS_BATCH_FILES + 1);
  });

  it("上限を超える11件はドメインエラーとして ConvexError で拒否し何も作らない", async () => {
    const ctx = createMutationCtx(createIdentity());

    await expect(
      createBatchHandler(ctx, {
        fileNames: Array.from(
          { length: MAX_RECEIPT_ANALYSIS_BATCH_FILES + 1 },
          (_, index) => `receipt-${index}.png`,
        ),
      }),
    ).rejects.toMatchObject({ data: "一度に解析できるのは10枚までです" });
    expect(ctx.db.insert).not.toHaveBeenCalled();
  });
});

describe("listJobsByBatchHandler", () => {
  it("未認証ユーザーは実行できない", async () => {
    const ctx = createQueryCtx(null);
    await expect(
      listJobsByBatchHandler(ctx, { batchId: "batch-1" as Id<"receiptAnalysisBatches"> }),
    ).rejects.toThrow(ConvexError);
  });

  it("他グループの batch は拒否する", async () => {
    const ctx = createQueryCtx(createIdentity(), {
      docs: {
        "batch-1": { groupId: "group-other", _id: "batch-1" },
      },
    });
    await expect(
      listJobsByBatchHandler(ctx, { batchId: "batch-1" as Id<"receiptAnalysisBatches"> }),
    ).rejects.toThrow(ConvexError);
  });
});

describe("retryImageJobHandler", () => {
  it("未認証ユーザーは実行できない", async () => {
    const ctx = createMutationCtx(null);
    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow(ConvexError);
  });

  it("failed と needs_review 以外の job は再試行できない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: GROUP_ID, status: "ready" },
      },
    });
    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow("Only failed or needs_review jobs can be retried");
  });

  it("failed job を queued に戻す", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: GROUP_ID, status: "failed" },
      },
    });
    await retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> });
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "queued", error: undefined }),
    );
  });

  it("needs_review job を queued に戻して再解析できる", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: GROUP_ID, status: "needs_review" },
      },
    });

    await retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> });

    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "queued", error: undefined }),
    );
  });

  it("needs_review でも他グループの job は再試行できない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: "group-other", status: "needs_review" },
      },
    });

    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow("Job not found");
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });

  it("queued job は二重に再試行できない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: GROUP_ID, status: "queued" },
      },
    });

    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow("Only failed or needs_review jobs can be retried");
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });

  it("retry 不可の拒否はドメインエラーとして ConvexError で返す", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": { groupId: GROUP_ID, status: "ready" },
      },
    });

    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toMatchObject({
      data: "Only failed or needs_review jobs can be retried",
    });
  });

  it("予期しないエラーは ConvexError に包まず再送出する", async () => {
    const unexpected = new TypeError("db connection lost");
    const ctx = createMutationCtx(createIdentity());
    vi.mocked(ctx.db.get)
      .mockResolvedValueOnce(createTestGroupDoc(GROUP_ID))
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(unexpected);

    await expect(
      retryImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toBe(unexpected);
  });
});

describe("cancelImageJobHandler", () => {
  it("未認証ユーザーは実行できない", async () => {
    const ctx = createMutationCtx(null);
    await expect(
      cancelImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow(ConvexError);
  });

  it("running job を cancelled にしてキューから外せる", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          status: "running",
        },
      },
    });

    await cancelImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> });

    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "cancelled", draftId: undefined }),
    );
  });

  it("draft 付き failed job は下書きと明細を削除して cancelled にする", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          status: "failed",
          draftId: "draft-1",
        },
        "draft-1": {
          _id: "draft-1",
          groupId: GROUP_ID,
          status: "failed",
        },
      },
      queryResult: [{ _id: "item-1" }],
    });

    await cancelImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> });

    expect(ctx.db.delete).toHaveBeenCalledWith("item-1");
    expect(ctx.db.delete).toHaveBeenCalledWith("draft-1");
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "cancelled" }),
    );
  });

  it("他グループの job は取り消せず、その下書きと明細を削除しない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: "group-other",
          status: "failed",
          draftId: "draft-1",
        },
        "draft-1": {
          _id: "draft-1",
          groupId: "group-other",
          status: "failed",
        },
      },
      queryResult: [{ _id: "item-1" }],
    });

    await expect(
      cancelImageJobHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).rejects.toThrow("Job not found");
    expect(ctx.db.delete).not.toHaveBeenCalled();
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });
});

describe("updateJobStatusHandler", () => {
  it("cancelled job に後続の解析結果が戻っても draft を残さない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          status: "cancelled",
        },
        "draft-1": {
          _id: "draft-1",
          groupId: GROUP_ID,
          status: "ready",
        },
      },
      queryResult: [{ _id: "item-1" }],
    });

    await updateJobStatusHandler(ctx, {
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      status: "ready",
      draftId: "draft-1" as Id<"aiExpenseDrafts">,
    });

    expect(ctx.db.delete).toHaveBeenCalledWith("item-1");
    expect(ctx.db.delete).toHaveBeenCalledWith("draft-1");
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });

  it("job が needs_review になったら batch に 60 分後の通知をスケジュールする", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "running",
        },
        "batch-1": {
          _id: "batch-1",
          groupId: GROUP_ID,
          createdByUserId: "https://issuer.example|user-001",
        },
      },
    });

    await updateJobStatusHandler(ctx, {
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      status: "needs_review",
      draftId: "draft-1" as Id<"aiExpenseDrafts">,
    });

    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "needs_review" }),
    );
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "batch-1",
      expect.objectContaining({ aiReviewNotificationScheduledAt: expect.any(Number) }),
    );
    expect(ctx.scheduler.runAfter).toHaveBeenCalledWith(
      60 * 60 * 1000,
      expect.anything(),
      expect.objectContaining({ batchId: "batch-1" }),
    );
  });

  it("通知スケジュール済みの batch には重複スケジュールしない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "running",
        },
        "batch-1": {
          _id: "batch-1",
          groupId: GROUP_ID,
          createdByUserId: "https://issuer.example|user-001",
          aiReviewNotificationScheduledAt: 1000,
        },
      },
    });

    await updateJobStatusHandler(ctx, {
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      status: "needs_review",
      draftId: "draft-1" as Id<"aiExpenseDrafts">,
    });

    expect(ctx.scheduler.runAfter).not.toHaveBeenCalled();
  });

  it("running への遷移では通知をスケジュールしない", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "queued",
        },
        [GROUP_ID]: {
          _id: GROUP_ID,
          name: "group",
          createdAt: 1,
          updatedAt: 1,
        },
        "batch-1": {
          _id: "batch-1",
          groupId: GROUP_ID,
          createdByUserId: "https://issuer.example|user-001",
        },
      },
    });

    await updateJobStatusHandler(ctx, {
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      status: "running",
    });

    expect(ctx.scheduler.runAfter).not.toHaveBeenCalled();
  });

  it("期待した旧draftから既に切り替わっていれば遅延startを拒否する", async () => {
    const ctx = createMutationCtx(createIdentity(), {
      docs: {
        "job-1": {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "ready",
          draftId: "draft-new",
        },
      },
    });

    const result = await updateJobStatusHandler(ctx, {
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      status: "running",
      expectedDraftId: "draft-old" as Id<"aiExpenseDrafts">,
    });

    expect(result).toEqual({ applied: false });
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });

  it.each(["ready", "running", "failed", "needs_review", "cancelled"] as const)(
    "status:%s の job は running に戻さない",
    async (status) => {
      const ctx = createMutationCtx(createIdentity(), {
        docs: {
          "job-1": {
            _id: "job-1",
            groupId: GROUP_ID,
            batchId: "batch-1",
            status,
          },
        },
      });

      const result = await updateJobStatusHandler(ctx, {
        jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
        status: "running",
        expectedDraftId: null,
      });

      expect(result).toEqual({ applied: false });
      expect(ctx.db.patch).not.toHaveBeenCalled();
    },
  );
});

describe("finalizeAnalysisAttemptHandler", () => {
  it.each([
    { status: "ready", groupId: GROUP_ID, deleted: true },
    { status: "registered", groupId: GROUP_ID, deleted: false },
    { status: "ready", groupId: "other-group", deleted: false },
  ])(
    "job消失時に生成draftのgroup/status境界を守る: $groupId/$status",
    async ({ status, groupId, deleted }) => {
      const ctx = createMutationCtx(createIdentity(), {
        docs: { "draft-new": { _id: "draft-new", groupId, status } },
        queryResult: [{ _id: "item-new" }],
      });
      await expect(
        finalizeAnalysisAttemptHandler(ctx, {
          jobId: "missing" as Id<"receiptAnalysisImageJobs">,
          groupId: GROUP_ID as Id<"groups">,
          expectedDraftId: null,
          newDraftId: "draft-new" as Id<"aiExpenseDrafts">,
          status: "ready",
        }),
      ).resolves.toEqual({ applied: false });
      expect(ctx.db.patch).not.toHaveBeenCalled();
      if (deleted) {
        expect(ctx.db.delete).toHaveBeenCalledWith("draft-new");
        expect(ctx.db.delete).toHaveBeenCalledWith("item-new");
      } else {
        expect(ctx.db.delete).not.toHaveBeenCalled();
      }
    },
  );

  it("解析開始直前にjobが削除されたら書き込まず終了する", async () => {
    const ctx = createMutationCtx(createIdentity());
    await expect(
      updateJobStatusHandler(ctx, {
        jobId: "missing" as Id<"receiptAnalysisImageJobs">,
        status: "running",
        expectedDraftId: null,
      }),
    ).resolves.toEqual({ applied: false });
    expect(ctx.db.patch).not.toHaveBeenCalled();
  });

  it("成功attemptだけがjobを切り替え、後着の失敗attemptは自分のdraftだけ片付ける", async () => {
    const docs = new Map<string, Record<string, unknown>>([
      [
        "job-1",
        {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "running",
          draftId: "draft-old",
        },
      ],
      ["batch-1", { _id: "batch-1", processedCount: 0, totalCount: 1 }],
      ["draft-old", { _id: "draft-old", groupId: GROUP_ID }],
      ["draft-success", { _id: "draft-success", groupId: GROUP_ID }],
      ["draft-failed", { _id: "draft-failed", groupId: GROUP_ID }],
    ]);
    const removed: string[] = [];
    const ctx = {
      db: {
        get: vi.fn(async (id: string) => docs.get(id) ?? null),
        patch: vi.fn(async (id: string, values: Record<string, unknown>) => {
          docs.set(id, { ...(docs.get(id) ?? {}), ...values });
        }),
        delete: vi.fn(async (id: string) => {
          removed.push(id);
          docs.delete(id);
        }),
        query: vi.fn(() => ({
          withIndex: vi.fn(() => ({
            collect: vi.fn(async () => []),
            order: vi.fn(() => ({ take: vi.fn(async () => []) })),
          })),
        })),
      },
      scheduler: { runAfter: vi.fn() },
    } as unknown as MutationCtx;

    const success = await finalizeAnalysisAttemptHandler(ctx, {
      groupId: GROUP_ID as Id<"groups">,
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      expectedDraftId: "draft-old" as Id<"aiExpenseDrafts">,
      newDraftId: "draft-success" as Id<"aiExpenseDrafts">,
      status: "ready",
    });
    const staleFailure = await finalizeAnalysisAttemptHandler(ctx, {
      groupId: GROUP_ID as Id<"groups">,
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      expectedDraftId: "draft-old" as Id<"aiExpenseDrafts">,
      newDraftId: "draft-failed" as Id<"aiExpenseDrafts">,
      status: "failed",
      error: "遅延失敗",
    });

    expect(success).toEqual({ applied: true });
    expect(staleFailure).toEqual({ applied: false });
    expect(docs.get("job-1")).toMatchObject({ status: "ready", draftId: "draft-success" });
    expect(removed).toEqual(expect.arrayContaining(["draft-old", "draft-failed"]));
    expect(removed).not.toContain("draft-success");
  });

  it("旧draftが編集中に変わっていれば再解析結果で上書きしない", async () => {
    const docs = new Map<string, Record<string, unknown>>([
      [
        "job-1",
        {
          _id: "job-1",
          groupId: GROUP_ID,
          batchId: "batch-1",
          status: "running",
          draftId: "draft-old",
        },
      ],
      [
        "batch-1",
        {
          _id: "batch-1",
          aiReviewNotificationScheduledAt: 1,
        },
      ],
      [
        "draft-old",
        {
          _id: "draft-old",
          groupId: GROUP_ID,
          status: "needs_review",
          updatedAt: 11,
        },
      ],
      [
        "draft-new",
        {
          _id: "draft-new",
          groupId: GROUP_ID,
          status: "ready",
          updatedAt: 20,
        },
      ],
    ]);
    const removed: string[] = [];
    const ctx = {
      db: {
        get: vi.fn(async (id: string) => docs.get(id) ?? null),
        patch: vi.fn(async (id: string, values: Record<string, unknown>) => {
          docs.set(id, { ...(docs.get(id) ?? {}), ...values });
        }),
        delete: vi.fn(async (id: string) => {
          removed.push(id);
          docs.delete(id);
        }),
        query: vi.fn(() => ({
          withIndex: vi.fn(() => ({ collect: vi.fn(async () => []) })),
        })),
      },
      scheduler: { runAfter: vi.fn() },
    } as unknown as MutationCtx;

    const result = await finalizeAnalysisAttemptHandler(ctx, {
      groupId: GROUP_ID as Id<"groups">,
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      expectedDraftId: "draft-old" as Id<"aiExpenseDrafts">,
      expectedDraftUpdatedAt: 10,
      newDraftId: "draft-new" as Id<"aiExpenseDrafts">,
      status: "ready",
    });

    expect(result).toEqual({ applied: false, reason: "draft_changed" });
    expect(docs.get("job-1")).toMatchObject({
      status: "needs_review",
      draftId: "draft-old",
    });
    expect(removed).toContain("draft-new");
    expect(removed).not.toContain("draft-old");
  });
});

describe("receipt analysis internal handlers", () => {
  it("batch/job取得と、確認待ちの下書きの件数を処理する", async () => {
    const batch = { _id: "batch-1", groupId: GROUP_ID, processedCount: 0, totalCount: 4 };
    const job = { _id: "job-1", batchId: "batch-1", status: "needs_review", draftId: "draft-1" };
    const ctx = createInternalCtx({
      docs: {
        "batch-1": batch,
        "job-1": job,
        "draft-1": { _id: "draft-1", groupId: GROUP_ID, status: "needs_review" },
        "draft-ready": { _id: "draft-ready", groupId: GROUP_ID, status: "ready" },
        "draft-other-group": { _id: "draft-other-group", groupId: "other", status: "needs_review" },
      },
      jobs: [
        job,
        // 下書きが確認・登録済み、別グループ、削除済み、未紐づけのジョブは数えない
        { status: "needs_review", draftId: "draft-ready" },
        { status: "needs_review", draftId: "draft-other-group" },
        { status: "needs_review", draftId: "draft-deleted" },
        { status: "needs_review" },
      ],
    });

    await expect(
      getBatchByIdHandler(ctx, { batchId: "batch-1" as Id<"receiptAnalysisBatches"> }),
    ).resolves.toBe(batch);
    await expect(
      getJobByIdHandler(ctx, { jobId: "job-1" as Id<"receiptAnalysisImageJobs"> }),
    ).resolves.toBe(job);
    await expect(
      createReceiptAnalysisStore(ctx as MutationCtx).countNeedsReviewDraftsByBatch("batch-1", 10),
    ).resolves.toBe(1);
    await expect(
      getJobByIdHandler(createInternalCtx(), {
        jobId: "missing" as Id<"receiptAnalysisImageJobs">,
      }),
    ).rejects.toThrow("Job not found");
  });

  it("終端状態で未スケジュールのbatchだけ通知を予約する", async () => {
    const ctx = createInternalCtx({
      docs: { "batch-1": { _id: "batch-1" } },
    });

    await scheduleAiReviewNotificationIfNeeded(ctx, {
      batchId: "batch-1" as Id<"receiptAnalysisBatches">,
      status: "running",
    });
    expect(ctx.db.patch).not.toHaveBeenCalled();

    await scheduleAiReviewNotificationIfNeeded(ctx, {
      batchId: "batch-1" as Id<"receiptAnalysisBatches">,
      status: "failed",
    });
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "batch-1",
      expect.objectContaining({ aiReviewNotificationScheduledAt: expect.any(Number) }),
    );
    expect(ctx.scheduler.runAfter).toHaveBeenCalledTimes(1);

    await scheduleAiReviewNotificationIfNeeded(ctx, {
      batchId: "missing" as Id<"receiptAnalysisBatches">,
      status: "failed",
    });
  });

  it("batch の進捗を job の実状態から再計算し、終端と単調増加を保つ", async () => {
    // 全 job が終端（1件 failed）なら件数は終端数になり status は partially_failed
    const failedCtx = createInternalCtx({
      docs: {
        "batch-1": { _id: "batch-1", processedCount: 0, totalCount: 1, status: "running" },
      },
      jobs: [{ status: "failed" }],
    });
    await recomputeBatchProgressHandler(failedCtx, {
      batchId: "batch-1" as Id<"receiptAnalysisBatches">,
    });
    expect(failedCtx.db.patch).toHaveBeenCalledWith(
      "batch-1",
      expect.objectContaining({ processedCount: 1, status: "partially_failed" }),
    );

    // 実行中の job が残る間は終端せず running のまま
    const runningCtx = createInternalCtx({
      docs: {
        "batch-2": { _id: "batch-2", processedCount: 0, totalCount: 2, status: "running" },
      },
      jobs: [{ status: "ready" }, { status: "running" }],
    });
    await recomputeBatchProgressHandler(runningCtx, {
      batchId: "batch-2" as Id<"receiptAnalysisBatches">,
    });
    expect(runningCtx.db.patch).toHaveBeenCalledWith(
      "batch-2",
      expect.objectContaining({ processedCount: 1, status: "running" }),
    );

    // 再試行で job が queued に戻っても processedCount は減らさず、終端済み status を待ち状態へ戻さない
    const retryCtx = createInternalCtx({
      docs: {
        "batch-3": { _id: "batch-3", processedCount: 1, totalCount: 1, status: "completed" },
      },
      jobs: [{ status: "queued" }],
    });
    await recomputeBatchProgressHandler(retryCtx, {
      batchId: "batch-3" as Id<"receiptAnalysisBatches">,
    });
    expect(retryCtx.db.patch).toHaveBeenCalledWith(
      "batch-3",
      expect.objectContaining({ processedCount: 1, status: "completed" }),
    );

    // batch が無ければ何もしない
    await expect(
      recomputeBatchProgressHandler(createInternalCtx(), {
        batchId: "missing" as Id<"receiptAnalysisBatches">,
      }),
    ).resolves.toBeUndefined();

    await expect(
      updateJobStatusHandler(createInternalCtx(), {
        jobId: "missing" as Id<"receiptAnalysisImageJobs">,
        status: "ready",
      }),
    ).rejects.toThrow("Job not found");
  });

  it("ユーザー所有の解析データを上限付きで削除する", async () => {
    const ctx = createInternalCtx({
      batches: [{ _id: "batch-1" }, { _id: "batch-2" }],
      jobs: [{ _id: "job-1" }, { _id: "job-2" }],
    });

    await expect(
      deleteReceiptAnalysisDataByUserBatchHandler(ctx, {
        groupId: "group-1" as Id<"groups">,
        userId: "user-1",
        limit: 1,
      }),
    ).resolves.toEqual({ deletedBatchCount: 1, deletedJobCount: 2, hasMore: true });
    expect(ctx.db.delete).toHaveBeenCalledWith("job-1");
    expect(ctx.db.delete).toHaveBeenCalledWith("batch-1");
  });
});

describe("listJobsByDraftIdsHandler", () => {
  it("候補が複数あっても下書き本体を読まない", async () => {
    const { listJobsByDraftIdsHandler } = await import("./queries");
    const ctx = createQueryCtx(createIdentity(), {
      docs: {
        "draft-1": { groupId: GROUP_ID },
        "draft-2": { groupId: GROUP_ID },
      },
    });
    await listJobsByDraftIdsHandler(ctx, {
      draftIds: ["draft-1", "draft-2"] as Id<"aiExpenseDrafts">[],
    });
    expect(ctx.db.get).not.toHaveBeenCalledWith("draft-1");
    expect(ctx.db.get).not.toHaveBeenCalledWith("draft-2");
    expect(ctx.db.query).not.toHaveBeenCalledWith("aiExpenseDrafts");
  });

  it("候補が複数あっても所属確認を1回だけ行う", async () => {
    const { listJobsByDraftIdsHandler } = await import("./queries");
    const ctx = createQueryCtx(createIdentity(), {
      docs: {
        "draft-1": { groupId: GROUP_ID },
        "draft-2": { groupId: GROUP_ID },
      },
    });
    await listJobsByDraftIdsHandler(ctx, {
      draftIds: ["draft-1", "draft-2"] as Id<"aiExpenseDrafts">[],
    });
    expect(ctx.auth.getUserIdentity).toHaveBeenCalledTimes(1);
    const queriedTables = vi.mocked(ctx.db.query).mock.calls.map(([table]) => table);
    expect(queriedTables.filter((table) => table === "groupMembers")).toHaveLength(1);
    expect(queriedTables.filter((table) => table === "receiptAnalysisImageJobs")).toHaveLength(2);
  });
});

describe("recoverStaleReceiptAnalysisJobsHandler", () => {
  it("初回解析で止まった古い running job は失敗 draft を作って紐づけ、終端遷移として通知も予約する", async () => {
    const staleJob = {
      _id: "job-stale",
      batchId: "batch-1",
      groupId: GROUP_ID,
      imageIndex: 0,
      fileName: "receipt.png",
      status: "running",
      updatedAt: 1,
    };
    const ctx = createInternalCtx({
      docs: {
        "job-stale": staleJob,
        "batch-1": { _id: "batch-1", createdByUserId: "user-1" },
      },
      jobs: [staleJob],
    });

    await expect(recoverStaleReceiptAnalysisJobsHandler(ctx)).resolves.toEqual({
      recoveredCount: 1,
    });
    expect(ctx.db.insert).toHaveBeenCalledWith(
      "aiExpenseDrafts",
      expect.objectContaining({
        groupId: GROUP_ID,
        createdByUserId: "user-1",
        sourceType: "image_upload",
        status: "failed",
        imageFileName: "receipt.png",
      }),
    );
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({
        status: "failed",
        draftId: "inserted-0",
        error: expect.any(String),
      }),
    );
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "batch-1",
      expect.objectContaining({ aiReviewNotificationScheduledAt: expect.any(Number) }),
    );
    expect(ctx.scheduler.runAfter).toHaveBeenCalledTimes(1);
  });

  it("古い queued job も失敗 draft を紐づけて failed に確定する", async () => {
    const staleJob = {
      _id: "job-stale",
      batchId: "batch-1",
      groupId: GROUP_ID,
      imageIndex: 0,
      fileName: "receipt.png",
      status: "queued",
      updatedAt: 1,
    };
    const ctx = createInternalCtx({
      docs: {
        "job-stale": staleJob,
        "batch-1": { _id: "batch-1" },
      },
      jobs: [staleJob],
    });

    await expect(recoverStaleReceiptAnalysisJobsHandler(ctx)).resolves.toEqual({
      recoveredCount: 1,
    });
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({ status: "failed", draftId: "inserted-0" }),
    );
  });

  it("再解析で止まった job は新しい draft を作らず既存 draft を維持して failed にする", async () => {
    const staleJob = {
      _id: "job-stale",
      batchId: "batch-1",
      groupId: GROUP_ID,
      imageIndex: 0,
      fileName: "receipt.png",
      status: "running",
      draftId: "draft-old",
      updatedAt: 1,
    };
    const ctx = createInternalCtx({
      docs: {
        "job-stale": staleJob,
        "batch-1": { _id: "batch-1" },
        "draft-old": { _id: "draft-old", groupId: GROUP_ID, status: "needs_review" },
      },
      jobs: [staleJob],
    });

    await expect(recoverStaleReceiptAnalysisJobsHandler(ctx)).resolves.toEqual({
      recoveredCount: 1,
    });
    expect(ctx.db.insert).not.toHaveBeenCalled();
    expect(ctx.db.patch).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({ status: "failed" }),
    );
    expect(ctx.db.delete).not.toHaveBeenCalledWith("draft-old");
  });

  it("回復で failed にした job への遅着 finalize は新しい draft を破棄して failed を維持する", async () => {
    const docs = new Map<string, Record<string, unknown>>([
      [
        "job-1",
        {
          _id: "job-1",
          batchId: "batch-1",
          groupId: GROUP_ID,
          imageIndex: 0,
          fileName: "receipt.png",
          status: "running",
          updatedAt: 1,
        },
      ],
      ["batch-1", { _id: "batch-1", processedCount: 0, totalCount: 1, status: "running" }],
      ["draft-late", { _id: "draft-late", groupId: GROUP_ID, status: "ready" }],
    ]);
    const staleRows = [docs.get("job-1")];
    const removed: string[] = [];
    let insertCount = 0;
    const ctx = {
      db: {
        get: vi.fn(async (id: string) => docs.get(id) ?? null),
        insert: vi.fn(async (_table: string, fields: Record<string, unknown>) => {
          const id = `inserted-${insertCount++}`;
          docs.set(id, { _id: id, ...fields });
          return id;
        }),
        patch: vi.fn(async (id: string, values: Record<string, unknown>) => {
          docs.set(id, { ...(docs.get(id) ?? {}), ...values });
        }),
        delete: vi.fn(async (id: string) => {
          removed.push(id);
          docs.delete(id);
        }),
        query: vi.fn((tableName: string) => ({
          withIndex: vi.fn((_indexName: string, builder?: (q: unknown) => unknown) => {
            const q = {
              eq: vi.fn().mockImplementation(() => q),
              lt: vi.fn().mockImplementation(() => q),
            };
            builder?.(q);
            const rows = tableName === "receiptAnalysisImageJobs" ? staleRows : [];
            return {
              take: vi.fn(async () => rows),
              collect: vi.fn(async () => rows),
              order: vi.fn(() => ({
                take: vi.fn(async () => rows),
                collect: vi.fn(async () => rows),
              })),
              unique: vi.fn(async () => null),
            };
          }),
        })),
      },
      scheduler: { runAfter: vi.fn() },
    } as unknown as MutationCtx;

    await expect(recoverStaleReceiptAnalysisJobsHandler(ctx)).resolves.toEqual({
      recoveredCount: 1,
    });
    expect(docs.get("job-1")).toMatchObject({
      status: "failed",
      draftId: "inserted-0",
      error: expect.any(String),
    });

    const late = await finalizeAnalysisAttemptHandler(ctx, {
      groupId: GROUP_ID as Id<"groups">,
      jobId: "job-1" as Id<"receiptAnalysisImageJobs">,
      expectedDraftId: null,
      newDraftId: "draft-late" as Id<"aiExpenseDrafts">,
      status: "ready",
    });

    expect(late).toEqual({ applied: false });
    expect(docs.get("job-1")).toMatchObject({ status: "failed", error: expect.any(String) });
    expect(removed).toContain("draft-late");
    expect(removed).not.toContain("inserted-0");
  });
});
