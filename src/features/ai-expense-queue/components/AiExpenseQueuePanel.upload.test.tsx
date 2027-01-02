import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { describe, expect, it, vi } from "vitest";
import "./AiExpenseQueuePanelTestMocks";
import { renderWithProviders } from "../../../test/render";
import { stubViewportWidth } from "../../../test/viewport";
import { theme } from "../../../theme";
import { AiExpenseQueuePanel } from "./AiExpenseQueuePanel";
import { categories, rejectImageDecoding } from "../../receipt-review/utils/testFixtures";
import {
  registerReadyDraftsAsExpenseEntriesMock,
  createBatchMock,
  analyzeImageJobMock,
  acceptReceiptImageExternalApiConsentMock,
  useQueryMock,
} from "./AiExpenseQueuePanelTestMocks";
import { createConvexClientError } from "../../../test/convexClientError";

describe("AiExpenseQueuePanel（アップロード）", () => {
  it("複数画像を選ぶとキューへ解析待ちとして追加される", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
        return [
          { _id: "job-1", fileName: "first-receipt.png", status: "queued" },
          { _id: "job-2", fileName: "second-payment.png", status: "queued" },
        ];
      }
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(screen.getByLabelText("読み取り用画像を追加"), [
      new File(["first"], "first-receipt.png", { type: "image/png" }),
      new File(["second"], "second-payment.png", { type: "image/png" }),
    ]);

    await waitFor(() => {
      expect(screen.getByText("first-receipt.png")).toBeInTheDocument();
      expect(screen.getByText("second-payment.png")).toBeInTheDocument();
      expect(screen.getAllByText("読み取り中", { exact: true })).toHaveLength(3);
    });

    expect(createBatchMock).toHaveBeenCalledWith({
      fileNames: ["first-receipt.png", "second-payment.png"],
    });
    expect(analyzeImageJobMock).toHaveBeenCalledTimes(2);
    expect(analyzeImageJobMock).toHaveBeenCalledWith({
      jobId: "job-1",
      imageDataUrl: "data:image/jpeg;base64,mockBase64Data",
    });
    expect(screen.queryByRole("dialog", { name: "下書き確認" })).not.toBeInTheDocument();
  });

  it("同一バッチの全画像がreadyになるまで一括登録を有効化しない", async () => {
    const user = userEvent.setup();
    let jobs: Array<{
      _id: string;
      batchId: string;
      fileName: string;
      status: string;
      draftId?: string;
    }> = [
      {
        _id: "job-1",
        batchId: "batch-1",
        fileName: "batch-first.png",
        status: "queued",
      },
      {
        _id: "job-2",
        batchId: "batch-1",
        fileName: "batch-second.png",
        status: "queued",
      },
    ];
    let readyDrafts: unknown[] = [];
    let reviewDrafts: unknown[] = [];
    let registeredDrafts: unknown[] = [];
    const firstDraft = {
      _id: "draft-batch-1",
      status: "ready",
      documentType: "receipt",
      imageFileName: "batch-first.png",
      shopName: "バッチ一店",
      amountYen: 100,
      date: "2026-06-01",
      categoryId: "cat-food",
      reviewReasons: [],
    };
    const secondDraft = {
      ...firstDraft,
      _id: "draft-batch-2",
      imageFileName: "batch-second.png",
      shopName: "バッチ二店",
      amountYen: 200,
    };

    useQueryMock.mockImplementation((reference: string, args: { status?: string }) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
        return jobs.filter((job) => job.status === "queued" || job.status === "running");
      }
      if (reference === "receiptAnalysisJobs.queries.listJobsByBatch") return jobs;
      if (reference === "aiExpenseDrafts.queries.listByStatus") {
        if (args.status === "ready") return readyDrafts;
        if (args.status === "needs_review") return reviewDrafts;
        if (args.status === "registered") return registeredDrafts;
        return [];
      }
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
      }
      return [];
    });

    const { rerender } = renderWithProviders(<AiExpenseQueuePanel />);
    await user.upload(screen.getByLabelText("読み取り用画像を追加"), [
      new File(["first"], "batch-first.png", { type: "image/png" }),
      new File(["second"], "batch-second.png", { type: "image/png" }),
    ]);

    expect(await screen.findByText("今回の追加 0/2件が登録できます")).toBeInTheDocument();
    expect(screen.getByText("解析待ち 2件")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "まとめて登録（0件）" })).toBeDisabled();

    jobs = [
      { ...jobs[0], status: "ready", draftId: "draft-batch-1" },
      { ...jobs[1], status: "needs_review", draftId: "draft-batch-2" },
    ];
    readyDrafts = [firstDraft];
    reviewDrafts = [{ ...secondDraft, status: "needs_review" }];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("今回の追加 1/2件が登録できます")).toBeInTheDocument();
      expect(screen.getAllByText("確認待ち 1件")).toHaveLength(2);
    });
    expect(screen.getByRole("button", { name: "まとめて登録（1件）" })).toBeDisabled();

    jobs = [{ ...jobs[0] }, { ...jobs[1], status: "ready", draftId: "draft-batch-2" }];
    readyDrafts = [firstDraft, secondDraft];
    reviewDrafts = [];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("今回の追加 2/2件が登録できます")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "まとめて登録（2件）" })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "まとめて登録（2件）" }));
    const confirmDialog = screen.getByRole("dialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "登録する" }));

    expect(registerReadyDraftsAsExpenseEntriesMock).toHaveBeenCalledWith({
      draftIds: ["draft-batch-1", "draft-batch-2"],
    });

    jobs = jobs.map((job) => ({ ...job, status: "registered" }));
    readyDrafts = [];
    registeredDrafts = [
      { ...firstDraft, status: "registered" },
      { ...secondDraft, status: "registered" },
    ];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByText("今回の追加 2/2件が登録できます")).not.toBeInTheDocument();
    });
  });

  describe("登録済み一覧の初回ページに入らない下書きを含むバッチ", () => {
    const batchJobs = [
      {
        _id: "job-1",
        batchId: "batch-1",
        fileName: "batch-first.png",
        status: "ready",
        draftId: "draft-batch-1",
      },
      {
        _id: "job-2",
        batchId: "batch-1",
        fileName: "batch-second.png",
        status: "ready",
        draftId: "draft-batch-2",
      },
    ];
    const registeredFirstDraft = {
      _id: "draft-batch-1",
      status: "registered",
      documentType: "receipt",
      imageFileName: "batch-first.png",
      shopName: "バッチ一店",
      amountYen: 100,
      date: "2026-06-01",
      categoryId: "cat-food",
      reviewReasons: [],
    };

    async function uploadBatch(unregisteredLists: "loaded" | "loading") {
      const user = userEvent.setup();
      let jobs: typeof batchJobs = batchJobs.map((job) => ({ ...job, status: "queued" }));
      useQueryMock.mockImplementation((reference: string, args: { status?: string }) => {
        if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
          return jobs.filter((job) => job.status === "queued" || job.status === "running");
        }
        if (reference === "receiptAnalysisJobs.queries.listJobsByBatch") return jobs;
        if (reference === "aiExpenseDrafts.queries.listByStatus") {
          // draft-batch-2 は登録済みだが、登録済み一覧の初回ページに入らない
          if (args.status === "registered") return [registeredFirstDraft];
          return unregisteredLists === "loaded" ? [] : undefined;
        }
        if (reference === "users.queries.getReceiptImageConsent") {
          return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
        }
        return [];
      });
      const { rerender } = renderWithProviders(<AiExpenseQueuePanel />);
      await user.upload(screen.getByLabelText("読み取り用画像を追加"), [
        new File(["first"], "batch-first.png", { type: "image/png" }),
        new File(["second"], "batch-second.png", { type: "image/png" }),
      ]);
      expect(await screen.findByText("今回の追加 0/2件が登録できます")).toBeInTheDocument();

      jobs = batchJobs;
      rerender(
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <AiExpenseQueuePanel />
        </ThemeProvider>,
      );
    }

    it("未登録の一覧にない下書きは登録済みとして数え、要約を閉じる", async () => {
      await uploadBatch("loaded");

      await waitFor(() => {
        expect(screen.queryByText(/今回の追加/)).not.toBeInTheDocument();
      });
      expect(screen.queryByText(/読み取り結果待ち/)).not.toBeInTheDocument();
    });

    it("未登録の一覧を読み込み中の間は登録済みとみなさない", async () => {
      await uploadBatch("loading");

      expect(await screen.findByText(/読み取り結果待ち 1件/)).toBeInTheDocument();
    });
  });

  it("1枚だけ追加した画像の解析完了後に確認フォームを自動表示する", async () => {
    const user = userEvent.setup();
    const jobs = [
      {
        _id: "job-auto",
        fileName: "receipt.png",
        status: "needs_review",
        draftId: "draft-auto",
      },
    ];
    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-auto" },
      jobs: [{ _id: "job-auto" }],
    });
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
        return jobs.filter((job) => job.status === "queued" || job.status === "running");
      }
      if (reference === "receiptAnalysisJobs.queries.listJobsByBatch") return jobs;
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
      }
      return [];
    });
    const props = {
      categories,
      initialReviewDrafts: {
        "draft-auto": {
          _id: "draft-auto",
          status: "needs_review" as const,
          documentType: "receipt" as const,
          shopName: "スーパー青葉",
          date: "2026-06-29",
          amountYen: 1200,
          categoryId: "cat-food",
          reviewReasons: ["user_confirmation_required"],
        },
      },
    };
    renderWithProviders(<AiExpenseQueuePanel {...props} />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    expect(await screen.findByRole("dialog", { name: "下書き確認" })).toBeInTheDocument();
    expect(screen.getByLabelText("支出日（レシート記載日）")).toHaveValue("2026-06-29");
  });

  it("画像送信に未同意なら同意ダイアログを表示して解析を開始しない", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );

    expect(await screen.findByRole("dialog", { name: "画像を読み取る" })).toBeInTheDocument();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
  });

  it("画像送信に同意すると保留した画像の解析を開始する", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-consent-1" },
      jobs: [{ _id: "job-consent-1" }],
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "画像を読み取る" }));

    await waitFor(() => {
      expect(acceptReceiptImageExternalApiConsentMock).toHaveBeenCalledTimes(1);
      expect(createBatchMock).toHaveBeenCalledWith({ fileNames: ["receipt.png"] });
      expect(analyzeImageJobMock).toHaveBeenCalledWith({
        jobId: "job-consent-1",
        imageDataUrl: "data:image/jpeg;base64,mockBase64Data",
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("画像送信への同意を断ると保留した画像を破棄する", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "手入力する" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(acceptReceiptImageExternalApiConsentMock).not.toHaveBeenCalled();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
  });

  it("画像送信の同意保存に失敗したら解析せずエラーを表示する", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    acceptReceiptImageExternalApiConsentMock.mockRejectedValueOnce(new Error("network failed"));
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "画像を読み取る" }));

    expect(
      await screen.findByText("同意状態を保存できませんでした。手入力をお試しください。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
  });

  it("同意の保存後に画像の追加が失敗したら、同意ではなく画像の追加の失敗として表示する", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    createBatchMock.mockRejectedValueOnce(new Error("network failed"));
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "画像を読み取る" }));

    expect(
      await screen.findByText("画像の追加に失敗しました。もう一度お試しください。"),
    ).toBeInTheDocument();
    expect(acceptReceiptImageExternalApiConsentMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/同意状態を保存できませんでした/)).not.toBeInTheDocument();
  });

  it.each([
    { inputLabel: "読み取り用画像を追加", fileName: "added-receipt.png", source: "画像選択" },
    {
      inputLabel: "読み取り用カメラ画像を追加",
      fileName: "added-camera.png",
      source: "カメラ撮影",
    },
  ])(
    "SPで$sourceから画像を追加すると操作部を開いて追加アイテムを表示する",
    async ({ inputLabel, fileName }) => {
      stubViewportWidth(390);
      const user = userEvent.setup();
      let jobs: Array<{ _id: string; batchId: string; fileName: string; status: string }> = [];
      createBatchMock.mockResolvedValueOnce({
        batch: { _id: "batch-added-1" },
        jobs: [{ _id: "job-added-1" }],
      });
      useQueryMock.mockImplementation((reference: string, _args: unknown) => {
        if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
          return jobs.filter((job) => job.status === "queued" || job.status === "running");
        }
        if (reference === "receiptAnalysisJobs.queries.listJobsByBatch") return jobs;
        if (reference === "users.queries.getReceiptImageConsent") {
          return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
        }
        return [];
      });
      const { rerender } = renderWithProviders(<AiExpenseQueuePanel />);

      await user.upload(
        screen.getByLabelText(inputLabel),
        new File(["receipt"], fileName, { type: "image/png" }),
      );
      await waitFor(() => {
        expect(createBatchMock).toHaveBeenCalledWith({ fileNames: [fileName] });
      });

      jobs = [
        {
          _id: "job-added-1",
          batchId: "batch-added-1",
          fileName,
          status: "queued",
        },
      ];
      rerender(
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <AiExpenseQueuePanel />
        </ThemeProvider>,
      );

      const toggle = await screen.findByRole("button", { name: "下書きを見る（1件）" });
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("region", { name: "読み取り中" })).toBeVisible();
      expect(screen.getByText(fileName)).toBeVisible();

      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await waitFor(() => {
        expect(screen.queryByRole("region", { name: "読み取り中" })).not.toBeInTheDocument();
      });
    },
  );

  it("撮影導線から画像を追加してもキューへ解析待ちとして追加される", async () => {
    const user = userEvent.setup();
    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-camera-1" },
      jobs: [{ _id: "job-camera-1" }, { _id: "job-camera-2" }],
    });
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") {
        return [{ _id: "job-camera-1", fileName: "camera-receipt.png", status: "queued" }];
      }
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(screen.getByLabelText("読み取り用カメラ画像を追加"), [
      new File(["camera"], "camera-receipt.png", { type: "image/png" }),
    ]);

    await waitFor(() => {
      expect(screen.getByText("camera-receipt.png")).toBeInTheDocument();
      expect(screen.getAllByText("読み取り中", { exact: true }).length).toBeGreaterThanOrEqual(2);
    });

    expect(createBatchMock).toHaveBeenCalledWith({
      fileNames: ["camera-receipt.png"],
    });
    expect(analyzeImageJobMock).toHaveBeenCalledWith({
      jobId: "job-camera-1",
      imageDataUrl: "data:image/jpeg;base64,mockBase64Data",
    });
  });

  it("画像追加時の読み込み失敗をUIエラーとして表示する", async () => {
    const user = userEvent.setup();
    const createImageBitmapSpy = rejectImageDecoding();
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["broken"], "broken-receipt.png", { type: "image/png" }),
    );

    expect(await screen.findByText(/画像の読み込みに失敗しました/)).toBeInTheDocument();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
    createImageBitmapSpy.mockRestore();
  });

  it("画像追加バッチの作成に失敗してもエラーを表示してinputをリセットする", async () => {
    const user = userEvent.setup();
    createBatchMock.mockRejectedValueOnce(createConvexClientError("グループを選択してください"));
    renderWithProviders(<AiExpenseQueuePanel />);

    const input = screen.getByLabelText("読み取り用画像を追加") as HTMLInputElement;
    await user.upload(input, new File(["receipt"], "receipt.png", { type: "image/png" }));

    expect(await screen.findByText("グループを選択してください")).toBeInTheDocument();
    expect(input.files).toHaveLength(0);
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
  });

  it("画像追加バッチを作成できなかった場合もエラーを表示する", async () => {
    const user = userEvent.setup();
    createBatchMock.mockResolvedValueOnce(undefined);
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );

    expect(
      await screen.findByText("画像の追加に失敗しました。もう一度お試しください。"),
    ).toBeInTheDocument();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
  });

  it("上限を超える枚数を選ぶと1枚もデコードせず理由を表示し、選び直せる", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AiExpenseQueuePanel />);
    const input = screen.getByLabelText("読み取り用画像を追加") as HTMLInputElement;
    const decodeSpy = vi.mocked(globalThis.createImageBitmap);
    decodeSpy.mockClear();

    const elevenNames = Array.from({ length: 11 }, (_, i) => `limit-${i + 1}.png`);
    await user.upload(
      input,
      elevenNames.map((name) => new File(["receipt"], name, { type: "image/png" })),
    );

    expect(await screen.findByText("一度に解析できるのは10枚までです")).toBeInTheDocument();
    expect(decodeSpy).not.toHaveBeenCalled();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
    expect(input.files).toHaveLength(0);

    const tenNames = elevenNames.slice(0, 10);
    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-limit-ok" },
      jobs: tenNames.map((_, i) => ({ _id: `job-limit-${i + 1}` })),
    });
    await user.upload(
      input,
      tenNames.map((name) => new File(["receipt"], name, { type: "image/png" })),
    );

    await waitFor(() => {
      expect(createBatchMock).toHaveBeenCalledWith({ fileNames: tenNames });
    });
    expect(analyzeImageJobMock).toHaveBeenCalledTimes(10);
  });

  it("上限以内の画像は1枚ずつ順に読み取り、送信順は選択順のままにする", async () => {
    const user = userEvent.setup();
    let inFlight = 0;
    let maxInFlight = 0;
    const decodeSpy = vi.mocked(globalThis.createImageBitmap).mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight -= 1;
      return { width: 100, height: 100, close: vi.fn() } as unknown as ImageBitmap;
    });
    const names = Array.from({ length: 10 }, (_, i) => `order-${i + 1}.png`);
    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-order" },
      jobs: names.map((_, i) => ({ _id: `job-order-${i + 1}` })),
    });
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      names.map((name) => new File(["receipt"], name, { type: "image/png" })),
    );

    await waitFor(() => {
      expect(analyzeImageJobMock).toHaveBeenCalledTimes(10);
    });
    expect(maxInFlight).toBe(1);
    expect(decodeSpy.mock.calls.map(([file]) => (file as File).name)).toEqual(names);
    expect(createBatchMock).toHaveBeenCalledWith({ fileNames: names });
    expect(analyzeImageJobMock.mock.calls.map(([args]) => args.jobId)).toEqual(
      names.map((_, i) => `job-order-${i + 1}`),
    );
  });

  it("上限超過のエラーは、次に1枚を選ぶと消えて同意済みの登録が進む", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);
    const input = screen.getByLabelText("読み取り用画像を追加") as HTMLInputElement;
    const elevenNames = Array.from({ length: 11 }, (_, i) => `over-${i + 1}.png`);

    await user.upload(
      input,
      elevenNames.map((name) => new File(["receipt"], name, { type: "image/png" })),
    );
    expect(await screen.findByText("一度に解析できるのは10枚までです")).toBeInTheDocument();

    createBatchMock.mockResolvedValueOnce({
      batch: { _id: "batch-recover" },
      jobs: [{ _id: "job-recover" }],
    });
    await user.upload(input, new File(["receipt"], "one.png", { type: "image/png" }));

    await waitFor(() => {
      expect(createBatchMock).toHaveBeenCalledWith({ fileNames: ["one.png"] });
    });
    expect(analyzeImageJobMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("一度に解析できるのは10枚までです")).not.toBeInTheDocument();
  });

  it("上限超過のエラーは、未同意で次に1枚を選んでも消えて同意ダイアログを出す", async () => {
    const user = userEvent.setup();
    useQueryMock.mockImplementation((reference: string, _args: unknown) => {
      if (reference === "receiptAnalysisJobs.queries.listActiveJobs") return [];
      if (reference === "users.queries.getReceiptImageConsent") {
        return { hasAcceptedExternalApiConsent: false, acceptedAt: null };
      }
      return [];
    });
    renderWithProviders(<AiExpenseQueuePanel />);
    const input = screen.getByLabelText("読み取り用画像を追加") as HTMLInputElement;
    const elevenNames = Array.from({ length: 11 }, (_, i) => `over-${i + 1}.png`);

    await user.upload(
      input,
      elevenNames.map((name) => new File(["receipt"], name, { type: "image/png" })),
    );
    expect(await screen.findByText("一度に解析できるのは10枚までです")).toBeInTheDocument();

    await user.upload(input, new File(["receipt"], "one.png", { type: "image/png" }));

    expect(await screen.findByRole("dialog", { name: "画像を読み取る" })).toBeInTheDocument();
    expect(screen.queryByText("一度に解析できるのは10枚までです")).not.toBeInTheDocument();
  });
});
