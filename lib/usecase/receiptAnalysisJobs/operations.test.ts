import { describe, expect, it, vi } from "vitest";
import type { ReceiptAnalysisJobRecord } from "../../domain/receiptAnalysisJobs/records";
import {
  MAX_RECEIPT_ANALYSIS_BATCH_FILES,
  RECEIPT_ANALYSIS_GROUP_SCOPE_ERROR,
  RECEIPT_ANALYSIS_STALE_JOB_ERROR,
  RECEIPT_ANALYSIS_STALE_JOB_MS,
  RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE,
  ReceiptAnalysisJobDomainError,
} from "../../domain/receiptAnalysisJobs/rules";
import type { ReceiptAnalysisStore } from "../../domain/receiptAnalysisJobs/store";
import {
  createReceiptAnalysisBatch,
  finalizeReceiptAnalysisAttempt,
  deleteReceiptAnalysisDataByUserBatch,
  recoverStaleReceiptAnalysisJobs,
  retryReceiptAnalysisJob,
  updateReceiptAnalysisJobStatus,
} from "./operations";

describe("createReceiptAnalysisBatch", () => {
  const fileNames = (count: number) =>
    Array.from({ length: count }, (_, index) => `receipt-${index}.png`);

  it("上限10件はbatchとjobを全件作成する", async () => {
    const jobs = new Map<string, ReceiptAnalysisJobRecord>();
    const store = {
      listActiveJobsByGroup: vi.fn().mockResolvedValue([]),
      insertBatch: vi.fn().mockResolvedValue("batch-1"),
      insertJob: vi.fn().mockImplementation(async (fields: { imageIndex: number }) => {
        const id = `job-${fields.imageIndex}`;
        jobs.set(id, { id, ...fields } as ReceiptAnalysisJobRecord);
        return id;
      }),
      getJob: vi.fn().mockImplementation(async (id: string) => jobs.get(id) ?? null),
      getBatch: vi
        .fn()
        .mockResolvedValue({ id: "batch-1", totalCount: MAX_RECEIPT_ANALYSIS_BATCH_FILES }),
    } as unknown as ReceiptAnalysisStore;

    const result = await createReceiptAnalysisBatch(
      store,
      "group-1",
      "user-1",
      fileNames(MAX_RECEIPT_ANALYSIS_BATCH_FILES),
    );

    expect(result.jobs).toHaveLength(MAX_RECEIPT_ANALYSIS_BATCH_FILES);
    expect(store.insertBatch).toHaveBeenCalledTimes(1);
    expect(store.insertJob).toHaveBeenCalledTimes(MAX_RECEIPT_ANALYSIS_BATCH_FILES);
  });

  it("上限を超える11件はドメインエラーで拒否しbatchもjobも作らない", async () => {
    const store = {
      insertBatch: vi.fn(),
      insertJob: vi.fn(),
      getJob: vi.fn(),
      getBatch: vi.fn(),
    } as unknown as ReceiptAnalysisStore;

    await expect(
      createReceiptAnalysisBatch(
        store,
        "group-1",
        "user-1",
        fileNames(MAX_RECEIPT_ANALYSIS_BATCH_FILES + 1),
      ),
    ).rejects.toBeInstanceOf(ReceiptAnalysisJobDomainError);
    await expect(
      createReceiptAnalysisBatch(
        store,
        "group-1",
        "user-1",
        fileNames(MAX_RECEIPT_ANALYSIS_BATCH_FILES + 1),
      ),
    ).rejects.toThrow("一度に解析できるのは10枚までです");
    expect(store.insertBatch).not.toHaveBeenCalled();
    expect(store.insertJob).not.toHaveBeenCalled();
  });
});

describe("updateReceiptAnalysisJobStatus", () => {
  const deps = (store: Partial<ReceiptAnalysisStore>) => ({
    store: store as ReceiptAnalysisStore,
    scheduler: { scheduleAiReviewCheck: vi.fn() },
  });

  it.each(["ready", "running", "failed", "needs_review", "cancelled"] as const)(
    "status:%s の job は running を適用しない",
    async (status) => {
      const store = {
        getJob: vi.fn().mockResolvedValue({ status, groupId: "group-1", batchId: "batch-1" }),
        patchJob: vi.fn(),
      };
      const result = await updateReceiptAnalysisJobStatus(deps(store), {
        jobId: "job-1",
        status: "running",
      });
      expect(result).toEqual({ applied: false });
      expect(store.patchJob).not.toHaveBeenCalled();
    },
  );

  it("queued の job は running に遷移する", async () => {
    const store = {
      getJob: vi
        .fn()
        .mockResolvedValue({ status: "queued", groupId: "group-1", batchId: "batch-1" }),
      patchJob: vi.fn(),
    };
    const result = await updateReceiptAnalysisJobStatus(deps(store), {
      jobId: "job-1",
      status: "running",
    });
    expect(result).toEqual({ applied: true });
    expect(store.patchJob).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "running" }),
    );
  });

  it("queued 以外へ遷移する更新は job の status を見ない", async () => {
    const store = {
      getJob: vi
        .fn()
        .mockResolvedValue({ status: "running", groupId: "group-1", batchId: "batch-1" }),
      patchJob: vi.fn(),
      getBatch: vi.fn().mockResolvedValue(null),
    };
    const result = await updateReceiptAnalysisJobStatus(deps(store), {
      jobId: "job-1",
      status: "needs_review",
      draftId: "draft-1",
    });
    expect(result).toEqual({ applied: true });
  });
});

describe("receipt analysis domain errors", () => {
  it("retry 不可の job はドメインエラーで拒否する", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({ status: "ready", groupId: "group-1" }),
    } as unknown as ReceiptAnalysisStore;
    await expect(retryReceiptAnalysisJob(store, "group-1", "job-1")).rejects.toBeInstanceOf(
      ReceiptAnalysisJobDomainError,
    );
    await expect(retryReceiptAnalysisJob(store, "group-1", "job-1")).rejects.toThrow(
      "Only failed or needs_review jobs can be retried",
    );
  });

  it("別グループの job は Job not found のドメインエラーで拒否する", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({ status: "failed", groupId: "group-2" }),
    } as unknown as ReceiptAnalysisStore;
    await expect(retryReceiptAnalysisJob(store, "group-1", "job-1")).rejects.toBeInstanceOf(
      ReceiptAnalysisJobDomainError,
    );
    await expect(retryReceiptAnalysisJob(store, "group-1", "job-1")).rejects.toThrow(
      "Job not found",
    );
  });
});

it("100件を超えるjobを全て削除するまでbatchを保持する", async () => {
  const jobs: ReceiptAnalysisJobRecord[] = Array.from({ length: 101 }, (_, imageIndex) => ({
    id: `job-${imageIndex}`,
    creationTime: imageIndex,
    batchId: "batch-1",
    groupId: "group-1",
    imageIndex,
    fileName: `${imageIndex}.jpg`,
    status: "queued",
    createdAt: 1,
    updatedAt: 1,
  }));
  let batchDeleted = false;
  const deleteBatch = vi.fn(async () => {
    batchDeleted = true;
  });
  const store = {
    takeBatchesByGroupAndUser: async () =>
      batchDeleted
        ? []
        : [
            {
              id: "batch-1",
              creationTime: 1,
              groupId: "group-1",
              createdByUserId: "user-1",
              totalCount: 101,
              processedCount: 0,
              status: "queued",
              createdAt: 1,
              updatedAt: 1,
            },
          ],
    listJobsByBatch: async () => jobs.slice(0, 100),
    deleteJob: async (id: string) => {
      const index = jobs.findIndex((job) => job.id === id);
      if (index >= 0) jobs.splice(index, 1);
    },
    deleteBatch,
  } as unknown as ReceiptAnalysisStore;

  await expect(
    deleteReceiptAnalysisDataByUserBatch(store, {
      groupId: "group-1",
      userId: "user-1",
    }),
  ).resolves.toEqual({ deletedBatchCount: 0, deletedJobCount: 100, hasMore: true });
  expect(deleteBatch).not.toHaveBeenCalled();

  await expect(
    deleteReceiptAnalysisDataByUserBatch(store, {
      groupId: "group-1",
      userId: "user-1",
    }),
  ).resolves.toEqual({ deletedBatchCount: 1, deletedJobCount: 1, hasMore: false });
  expect(jobs).toHaveLength(0);
  expect(deleteBatch).toHaveBeenCalledOnce();
});

it("解析中にjobが削除されたら生成結果だけを片付けて終了する", async () => {
  const store = {
    getJob: vi.fn().mockResolvedValue(null),
    findJobByDraftId: vi.fn().mockResolvedValue(null),
    deleteDraftAndItems: vi.fn(),
    patchJob: vi.fn(),
  } as unknown as ReceiptAnalysisStore;
  await expect(
    finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "deleted-job",
        groupId: "group-1",
        expectedDraftId: null,
        newDraftId: "generated-draft",
        status: "ready",
      },
    ),
  ).resolves.toEqual({ applied: false });
  expect(store.deleteDraftAndItems).toHaveBeenCalledWith("generated-draft", "group-1");
  expect(store.patchJob).not.toHaveBeenCalled();
});

it.each(["preserved", "linked"])("job消失時も%s draftを削除しない", async (kind) => {
  const store = {
    getJob: vi.fn().mockResolvedValue(null),
    findJobByDraftId: vi.fn().mockResolvedValue(kind === "linked" ? { id: "other-job" } : null),
    deleteDraftAndItems: vi.fn(),
  } as unknown as ReceiptAnalysisStore;
  await expect(
    finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "deleted-job",
        groupId: "group-1",
        expectedDraftId: kind === "preserved" ? "draft" : null,
        newDraftId: "draft",
        status: "ready",
      },
    ),
  ).resolves.toEqual({ applied: false });
  expect(store.deleteDraftAndItems).not.toHaveBeenCalled();
});

it("旧actionからgroupIdなしで届く完了更新も受理する", async () => {
  const store = {
    getJob: vi
      .fn()
      .mockResolvedValue({ groupId: "group-1", draftId: "new-draft", status: "ready" }),
    getDraft: vi
      .fn()
      .mockResolvedValue({ id: "new-draft", groupId: "group-1", status: "ready", updatedAt: 1 }),
    deleteDraftAndItems: vi.fn(),
  } as unknown as ReceiptAnalysisStore;
  await expect(
    finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job",
        expectedDraftId: null,
        newDraftId: "new-draft",
        status: "ready",
      },
    ),
  ).resolves.toEqual({ applied: false });
  expect(store.deleteDraftAndItems).not.toHaveBeenCalled();
});

it("旧actionのjobが消失してgroupも不明なら推測でdraftを削除しない", async () => {
  const store = {
    getJob: vi.fn().mockResolvedValue(null),
    deleteDraftAndItems: vi.fn(),
  } as unknown as ReceiptAnalysisStore;
  await expect(
    finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job",
        expectedDraftId: null,
        newDraftId: "draft",
        status: "ready",
      },
    ),
  ).resolves.toEqual({ applied: false });
  expect(store.deleteDraftAndItems).not.toHaveBeenCalled();
});

describe("recoverStaleReceiptAnalysisJobs", () => {
  const staleJob = (overrides: Partial<ReceiptAnalysisJobRecord> = {}) =>
    ({
      id: "job-stale",
      creationTime: 1,
      batchId: "batch-1",
      groupId: "group-1",
      imageIndex: 0,
      fileName: "receipt.png",
      status: "running",
      createdAt: 1,
      updatedAt: 1,
      ...overrides,
    }) as ReceiptAnalysisJobRecord;

  const deps = (store: Partial<ReceiptAnalysisStore>) => ({
    store: store as ReceiptAnalysisStore,
    scheduler: { scheduleAiReviewCheck: vi.fn() },
  });

  it("running / queued の両方を status+updatedAt の index で検索し、1回あたりの件数に上限を付ける", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValue([]),
    });
    await recoverStaleReceiptAnalysisJobs(d, now);

    const cutoff = now - RECEIPT_ANALYSIS_STALE_JOB_MS;
    expect(d.store.listJobsByStatusUpdatedBefore).toHaveBeenCalledWith(
      "running",
      cutoff,
      RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE,
    );
    expect(d.store.listJobsByStatusUpdatedBefore).toHaveBeenCalledWith(
      "queued",
      cutoff,
      RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE,
    );
  });

  it("初回解析で止まった古い running job は失敗 draft を作って job に紐づけ、日本語エラーと通知予約を既存遷移で行う", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const job = staleJob({ updatedAt: now - RECEIPT_ANALYSIS_STALE_JOB_MS - 1 });
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValueOnce([job]).mockResolvedValue([]),
      getJob: vi.fn().mockResolvedValue(job),
      getBatch: vi.fn().mockResolvedValue({
        id: "batch-1",
        createdByUserId: "user-1",
        processedCount: 0,
        totalCount: 1,
        status: "running",
      }),
      listJobsByBatch: vi.fn().mockResolvedValue([]),
      insertFailedAnalysisDraft: vi.fn().mockResolvedValue("draft-fail"),
      patchJob: vi.fn(),
      patchBatch: vi.fn(),
    });
    const result = await recoverStaleReceiptAnalysisJobs(d, now);

    expect(d.store.insertFailedAnalysisDraft).toHaveBeenCalledWith({
      groupId: "group-1",
      createdByUserId: "user-1",
      imageFileName: "receipt.png",
      warning: RECEIPT_ANALYSIS_STALE_JOB_ERROR,
    });
    expect(d.store.patchJob).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({
        status: "failed",
        draftId: "draft-fail",
        error: RECEIPT_ANALYSIS_STALE_JOB_ERROR,
      }),
    );
    expect(d.store.patchBatch).toHaveBeenCalledWith(
      "batch-1",
      expect.objectContaining({ aiReviewNotificationScheduledAt: now }),
    );
    expect(d.scheduler.scheduleAiReviewCheck).toHaveBeenCalledWith(60 * 60 * 1000, "batch-1");
    expect(result).toEqual({ recoveredCount: 1 });
  });

  it("古い queued job も失敗 draft を紐づけて failed に確定する", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const job = staleJob({
      status: "queued",
      updatedAt: now - RECEIPT_ANALYSIS_STALE_JOB_MS - 1,
    });
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([job]),
      getJob: vi.fn().mockResolvedValue(job),
      getBatch: vi.fn().mockResolvedValue({
        id: "batch-1",
        createdByUserId: "user-1",
        processedCount: 0,
        totalCount: 1,
        status: "running",
      }),
      listJobsByBatch: vi.fn().mockResolvedValue([]),
      insertFailedAnalysisDraft: vi.fn().mockResolvedValue("draft-fail"),
      patchJob: vi.fn(),
      patchBatch: vi.fn(),
    });
    const result = await recoverStaleReceiptAnalysisJobs(d, now);

    expect(d.store.patchJob).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({ status: "failed", draftId: "draft-fail" }),
    );
    expect(result).toEqual({ recoveredCount: 1 });
  });

  it("再解析で止まった job は新しい draft を作らず既存 draft を維持して failed にする", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const job = staleJob({
      draftId: "draft-old",
      updatedAt: now - RECEIPT_ANALYSIS_STALE_JOB_MS - 1,
    });
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValueOnce([job]).mockResolvedValue([]),
      getJob: vi.fn().mockResolvedValue(job),
      getBatch: vi.fn().mockResolvedValue({
        id: "batch-1",
        processedCount: 0,
        totalCount: 1,
        status: "running",
      }),
      listJobsByBatch: vi.fn().mockResolvedValue([]),
      insertFailedAnalysisDraft: vi.fn(),
      deleteDraftAndItems: vi.fn(),
      patchJob: vi.fn(),
      patchBatch: vi.fn(),
    });
    const result = await recoverStaleReceiptAnalysisJobs(d, now);

    expect(d.store.insertFailedAnalysisDraft).not.toHaveBeenCalled();
    expect(d.store.deleteDraftAndItems).not.toHaveBeenCalledWith("draft-old", "group-1");
    expect(d.store.patchJob).toHaveBeenCalledWith(
      "job-stale",
      expect.objectContaining({ status: "failed", error: RECEIPT_ANALYSIS_STALE_JOB_ERROR }),
    );
    expect(vi.mocked(d.store.patchJob).mock.calls[0][1]).not.toHaveProperty("draftId");
    expect(result).toEqual({ recoveredCount: 1 });
  });

  it("まだ新しい running / queued job は触らない", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const fresh = staleJob({ status: "running", updatedAt: now });
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValue([fresh]),
      getJob: vi.fn().mockResolvedValue(fresh),
      insertFailedAnalysisDraft: vi.fn(),
      patchJob: vi.fn(),
    });
    const result = await recoverStaleReceiptAnalysisJobs(d, now);

    expect(d.store.patchJob).not.toHaveBeenCalled();
    expect(d.store.insertFailedAnalysisDraft).not.toHaveBeenCalled();
    expect(result).toEqual({ recoveredCount: 0 });
  });

  it("running / queued 以外の job が返ってきても状態を変えない", async () => {
    const store = {
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValue([staleJob({ status: "ready" })]),
      getJob: vi.fn().mockResolvedValue(staleJob({ status: "ready" })),
      insertFailedAnalysisDraft: vi.fn(),
      patchJob: vi.fn(),
    } as unknown as ReceiptAnalysisStore;
    const result = await recoverStaleReceiptAnalysisJobs(deps(store), 1000);

    expect(store.patchJob).not.toHaveBeenCalled();
    expect(store.insertFailedAnalysisDraft).not.toHaveBeenCalled();
    expect(result).toEqual({ recoveredCount: 0 });
  });

  it("failed への遷移が適用されなければ作った失敗 draft を破棄する", async () => {
    const now = 10 * RECEIPT_ANALYSIS_STALE_JOB_MS;
    const listed = staleJob({ updatedAt: now - RECEIPT_ANALYSIS_STALE_JOB_MS - 1 });
    const d = deps({
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValueOnce([listed]).mockResolvedValue([]),
      getJob: vi.fn().mockResolvedValue(staleJob({ status: "cancelled" })),
      getBatch: vi.fn().mockResolvedValue({ id: "batch-1" }),
      insertFailedAnalysisDraft: vi.fn().mockResolvedValue("draft-fail"),
      deleteDraftAndItems: vi.fn(),
      patchJob: vi.fn(),
      patchBatch: vi.fn(),
    });
    const result = await recoverStaleReceiptAnalysisJobs(d, now);

    expect(d.store.deleteDraftAndItems).toHaveBeenCalledWith("draft-fail", "group-1");
    expect(result).toEqual({ recoveredCount: 0 });
  });

  it("一覧が空なら何もしない", async () => {
    const store = {
      listJobsByStatusUpdatedBefore: vi.fn().mockResolvedValue([]),
      getJob: vi.fn(),
      insertFailedAnalysisDraft: vi.fn(),
      patchJob: vi.fn(),
    } as unknown as ReceiptAnalysisStore;
    const result = await recoverStaleReceiptAnalysisJobs(deps(store), 1000);

    expect(store.getJob).not.toHaveBeenCalled();
    expect(store.insertFailedAnalysisDraft).not.toHaveBeenCalled();
    expect(store.patchJob).not.toHaveBeenCalled();
    expect(result).toEqual({ recoveredCount: 0 });
  });
});

describe("回復と遅れて終わる解析の競合", () => {
  it("failed 確定後に届く finalize は新しい draft だけ破棄して状態を維持する", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        batchId: "batch-1",
        groupId: "group-1",
        status: "failed",
      }),
      getDraft: vi
        .fn()
        .mockResolvedValue({ id: "draft-late", groupId: "group-1", status: "ready", updatedAt: 1 }),
      deleteDraftAndItems: vi.fn(),
      clearJobFields: vi.fn(),
      patchJob: vi.fn(),
    } as unknown as ReceiptAnalysisStore;
    const result = await finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job-1",
        groupId: "group-1",
        expectedDraftId: null,
        newDraftId: "draft-late",
        status: "ready",
      },
    );

    expect(result).toEqual({ applied: false });
    expect(store.deleteDraftAndItems).toHaveBeenCalledWith("draft-late", "group-1");
    expect(store.clearJobFields).not.toHaveBeenCalled();
    expect(store.patchJob).not.toHaveBeenCalled();
  });

  it("ready 確定後に届く重複 finalize も新しい draft だけ破棄して状態を維持する", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        batchId: "batch-1",
        groupId: "group-1",
        status: "ready",
        draftId: "draft-won",
      }),
      getDraft: vi
        .fn()
        .mockResolvedValue({ id: "draft-late", groupId: "group-1", status: "ready", updatedAt: 1 }),
      deleteDraftAndItems: vi.fn(),
      clearJobFields: vi.fn(),
    } as unknown as ReceiptAnalysisStore;
    const result = await finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job-1",
        groupId: "group-1",
        expectedDraftId: "draft-won",
        newDraftId: "draft-late",
        status: "ready",
      },
    );

    expect(result).toEqual({ applied: false });
    expect(store.deleteDraftAndItems).toHaveBeenCalledWith("draft-late", "group-1");
    expect(store.clearJobFields).not.toHaveBeenCalled();
  });
});

describe("finalizeReceiptAnalysisAttempt の group 境界", () => {
  it("job と異なる group に保存された draft は採用せず実際の group で削除して job を failed にする", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        batchId: "batch-1",
        groupId: "group-1",
        status: "running",
      }),
      getDraft: vi.fn().mockResolvedValue({
        id: "draft-x",
        groupId: "group-2",
        status: "ready",
        updatedAt: 1,
      }),
      deleteDraftAndItems: vi.fn(),
      clearJobFields: vi.fn(),
      patchJob: vi.fn(),
      getBatch: vi.fn().mockResolvedValue(null),
    } as unknown as ReceiptAnalysisStore;

    const result = await finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job-1",
        groupId: "group-1",
        expectedDraftId: null,
        newDraftId: "draft-x",
        status: "ready",
      },
    );

    expect(result).toEqual({ applied: true });
    expect(store.deleteDraftAndItems).toHaveBeenCalledWith("draft-x", "group-2");
    expect(store.clearJobFields).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "failed", error: RECEIPT_ANALYSIS_GROUP_SCOPE_ERROR }),
    );
    expect(store.patchJob).not.toHaveBeenCalled();
  });

  it("cancelled job への遅着は group 不一致 draft を実 group で破棄し job 状態を維持する", async () => {
    const store = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        batchId: "batch-1",
        groupId: "group-1",
        status: "cancelled",
      }),
      getDraft: vi.fn().mockResolvedValue({
        id: "draft-x",
        groupId: "group-2",
        status: "ready",
        updatedAt: 1,
      }),
      deleteDraftAndItems: vi.fn(),
      clearJobFields: vi.fn(),
      patchJob: vi.fn(),
    } as unknown as ReceiptAnalysisStore;

    const result = await finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job-1",
        groupId: "group-1",
        expectedDraftId: null,
        newDraftId: "draft-x",
        status: "ready",
      },
    );

    expect(result).toEqual({ applied: false });
    expect(store.deleteDraftAndItems).toHaveBeenCalledTimes(1);
    expect(store.deleteDraftAndItems).toHaveBeenCalledWith("draft-x", "group-2");
    expect(store.clearJobFields).not.toHaveBeenCalled();
    expect(store.patchJob).not.toHaveBeenCalled();
  });

  it("再解析で旧 draft がある job も group 不一致なら failed にし旧 draft を維持する", async () => {
    const drafts: Record<
      string,
      { id: string; groupId: string; status: string; updatedAt: number }
    > = {
      "draft-x": { id: "draft-x", groupId: "group-2", status: "ready", updatedAt: 20 },
      "draft-old": { id: "draft-old", groupId: "group-1", status: "needs_review", updatedAt: 10 },
    };
    const store = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        batchId: "batch-1",
        groupId: "group-1",
        status: "running",
        draftId: "draft-old",
      }),
      getDraft: vi.fn().mockImplementation(async (id: string) => drafts[id] ?? null),
      deleteDraftAndItems: vi.fn(),
      clearJobFields: vi.fn(),
      patchJob: vi.fn(),
      getBatch: vi.fn().mockResolvedValue(null),
    } as unknown as ReceiptAnalysisStore;

    const result = await finalizeReceiptAnalysisAttempt(
      { store, scheduler: { scheduleAiReviewCheck: vi.fn() } },
      {
        jobId: "job-1",
        groupId: "group-1",
        expectedDraftId: "draft-old",
        expectedDraftUpdatedAt: 10,
        newDraftId: "draft-x",
        status: "ready",
      },
    );

    expect(result).toEqual({ applied: true });
    expect(store.deleteDraftAndItems).toHaveBeenCalledWith("draft-x", "group-2");
    expect(store.deleteDraftAndItems).not.toHaveBeenCalledWith("draft-old", expect.anything());
    expect(store.clearJobFields).toHaveBeenCalledWith(
      "job-1",
      expect.objectContaining({ status: "failed", error: RECEIPT_ANALYSIS_GROUP_SCOPE_ERROR }),
    );
    const patch = vi.mocked(store.clearJobFields).mock.calls[0][1] as Record<string, unknown>;
    expect(patch).not.toHaveProperty("draftId");
    expect(patch).not.toHaveProperty("clearDraftId");
  });
});
