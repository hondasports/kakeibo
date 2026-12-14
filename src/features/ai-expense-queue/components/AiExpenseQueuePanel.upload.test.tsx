import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { describe, expect, it } from "vitest";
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

  it("バッチの解析が完了すると自動登録が進み、すべて登録されると要約が閉じる", async () => {
    // Issue #1766: 解析が確定した下書きはサーバー側で自動登録される。
    // バッチ要約は登録済み件数を示し、手動登録のボタンは自動登録に失敗した下書きがあるときだけ出る。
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

    expect(await screen.findByText("今回の追加 0/2件を登録しました")).toBeInTheDocument();
    expect(screen.getByText("解析待ち 2件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /まとめて登録/ })).not.toBeInTheDocument();

    // job-1 は解析完了と同時に自動登録され、job-2 は確認待ちに残る。
    jobs = [
      { ...jobs[0], status: "registered", draftId: "draft-batch-1" },
      { ...jobs[1], status: "needs_review", draftId: "draft-batch-2" },
    ];
    registeredDrafts = [{ ...firstDraft, status: "registered" }];
    reviewDrafts = [{ ...secondDraft, status: "needs_review" }];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("今回の追加 1/2件を登録しました")).toBeInTheDocument();
      expect(screen.getAllByText("確認待ち 1件").length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByRole("button", { name: /まとめて登録/ })).not.toBeInTheDocument();

    // job-2 も確認が解決して自動登録されると、全件登録済みになり要約は閉じる。
    jobs = jobs.map((job) => ({ ...job, status: "registered" }));
    reviewDrafts = [];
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
      expect(screen.queryByText(/今回の追加/)).not.toBeInTheDocument();
    });
  });

  it("自動登録できなかった下書きは解析完了後にまとめて登録で再試行できる", async () => {
    // Issue #1766: 自動登録に失敗した下書きは ready に残り、まとめて登録が再試行として使える。
    // ただし解析中の画像が残る間は無効化する。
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
    const autoRegistrationError =
      "カテゴリが削除または無効になっているため、自動登録できませんでした。下書きを開いてカテゴリを選び直してください。";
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
      autoRegistrationError,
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
    expect(await screen.findByText("今回の追加 0/2件を登録しました")).toBeInTheDocument();

    // job-1 は自動登録に失敗して ready に残り、job-2 はまだ解析中。
    jobs = [
      { ...jobs[0], status: "ready", draftId: "draft-batch-1" },
      { ...jobs[1], status: "running" },
    ];
    readyDrafts = [firstDraft];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/登録できなかったもの 1件/)).toBeInTheDocument();
      expect(screen.getByText(/解析中 1件/)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "まとめて登録（1件）" })).toBeDisabled();
    expect(screen.getByText("解析が終わるまで登録できません")).toBeInTheDocument();

    // job-2 も自動登録に失敗すると、解析中が無くなるので再試行できる。
    jobs = [{ ...jobs[0] }, { ...jobs[1], status: "ready", draftId: "draft-batch-2" }];
    readyDrafts = [firstDraft, secondDraft];
    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AiExpenseQueuePanel />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("登録できなかったもの 2件")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "まとめて登録（2件）" })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "まとめて登録（2件）" }));
    const confirmDialog = screen.getByRole("dialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "登録する" }));

    expect(registerReadyDraftsAsExpenseEntriesMock).toHaveBeenCalledWith({
      draftIds: ["draft-batch-1", "draft-batch-2"],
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
      // draft-batch-1 は登録済みの一覧に入っているため、追加直後から登録済みとして数えられる。
      expect(await screen.findByText("今回の追加 1/2件を登録しました")).toBeInTheDocument();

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
    acceptReceiptImageExternalApiConsentMock.mockRejectedValueOnce(
      new Error("同意状態の保存に失敗しました"),
    );
    renderWithProviders(<AiExpenseQueuePanel />);

    await user.upload(
      screen.getByLabelText("読み取り用画像を追加"),
      new File(["receipt"], "receipt.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "画像を読み取る" }));

    expect(await screen.findByText("同意状態の保存に失敗しました")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(createBatchMock).not.toHaveBeenCalled();
    expect(analyzeImageJobMock).not.toHaveBeenCalled();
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
    createBatchMock.mockRejectedValueOnce(new Error("画像の追加に失敗しました"));
    renderWithProviders(<AiExpenseQueuePanel />);

    const input = screen.getByLabelText("読み取り用画像を追加") as HTMLInputElement;
    await user.upload(input, new File(["receipt"], "receipt.png", { type: "image/png" }));

    expect(await screen.findByText("画像の追加に失敗しました")).toBeInTheDocument();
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
});
