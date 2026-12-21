import { beforeEach, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";

const {
  createExpenseEntriesMock,
  createIncomeEntryMock,
  deleteExpenseEntryMock,
  aiExpenseDraftsByStatusQueryMock,
  entryFavoritesQueryMock,
  saveEntryFavoriteMock,
} = vi.hoisted(() => ({
  createExpenseEntriesMock: vi.fn(),
  createIncomeEntryMock: vi.fn(),
  deleteExpenseEntryMock: vi.fn(),
  aiExpenseDraftsByStatusQueryMock: vi.fn(),
  entryFavoritesQueryMock: vi.fn(),
  saveEntryFavoriteMock: vi.fn(),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    expenseEntries: {
      mutations: {
        createExpenseEntries: "expenseEntries.mutations.createExpenseEntries",
        createIncomeEntry: "expenseEntries.mutations.createIncomeEntry",
        deleteExpenseEntry: "expenseEntries.mutations.deleteExpenseEntry",
      },
    },
    aiExpenseDrafts: {
      mutations: {
        deleteDraft: "aiExpenseDrafts.mutations.deleteDraft",
      },
      queries: {
        listByStatus: "aiExpenseDrafts.queries.listByStatus",
        listByStatusPaginated: "aiExpenseDrafts.queries.listByStatusPaginated",
      },
    },
    entryFavorites: {
      mutations: {
        saveEntryFavorite: "entryFavorites.mutations.saveEntryFavorite",
        deleteEntryFavorite: "entryFavorites.mutations.deleteEntryFavorite",
      },
      queries: {
        listEntryFavorites: "entryFavorites.queries.listEntryFavorites",
      },
    },
    users: {
      mutations: {
        acceptReceiptImageExternalApiConsent:
          "users.mutations.acceptReceiptImageExternalApiConsent",
      },
      queries: {
        getReceiptImageConsent: "users.queries.getReceiptImageConsent",
      },
    },
    receiptAnalysisJobs: {
      queries: {
        listActiveJobs: "receiptAnalysisJobs.queries.listActiveJobs",
        listJobsByBatch: "receiptAnalysisJobs.queries.listJobsByBatch",
        listJobsByDraftIds: "receiptAnalysisJobs.queries.listJobsByDraftIds",
      },
      mutations: {
        createBatch: "receiptAnalysisJobs.mutations.createBatch",
        retryImageJob: "receiptAnalysisJobs.mutations.retryImageJob",
        cancelImageJob: "receiptAnalysisJobs.mutations.cancelImageJob",
      },
      actions: {
        analyzeImageJob: "receiptAnalysisJobs.actions.analyzeImageJob",
      },
    },
  },
}));

vi.mock("convex/react", () => ({
  useMutation: (functionRef: string) => {
    if (functionRef === "expenseEntries.mutations.createExpenseEntries") {
      return createExpenseEntriesMock;
    }
    if (functionRef === "expenseEntries.mutations.createIncomeEntry") {
      return createIncomeEntryMock;
    }
    if (functionRef === "expenseEntries.mutations.deleteExpenseEntry") {
      return deleteExpenseEntryMock;
    }
    if (functionRef === "aiExpenseDrafts.mutations.deleteDraft") {
      return vi.fn().mockResolvedValue({ deleted: true });
    }
    if (functionRef === "receiptAnalysisJobs.mutations.createBatch") {
      return vi.fn().mockResolvedValue({ batch: { _id: "batch-1" }, jobs: [] });
    }
    if (functionRef === "receiptAnalysisJobs.mutations.retryImageJob") {
      return vi.fn().mockResolvedValue(undefined);
    }
    if (functionRef === "receiptAnalysisJobs.mutations.cancelImageJob") {
      return vi.fn().mockResolvedValue(undefined);
    }
    if (functionRef === "users.mutations.acceptReceiptImageExternalApiConsent") {
      return vi.fn().mockResolvedValue(undefined);
    }
    if (functionRef === "entryFavorites.mutations.saveEntryFavorite") {
      return saveEntryFavoriteMock;
    }
    return vi.fn().mockResolvedValue(undefined);
  },
  useAction: (functionRef: string) => {
    if (functionRef === "receiptAnalysisJobs.actions.analyzeImageJob") {
      return vi.fn().mockResolvedValue(undefined);
    }
    return vi.fn().mockResolvedValue(undefined);
  },
  useQuery: (functionRef: string, args?: unknown) => {
    if (functionRef === "users.queries.getReceiptImageConsent") {
      return { hasAcceptedExternalApiConsent: true, acceptedAt: 1234567890 };
    }
    if (functionRef === "aiExpenseDrafts.queries.listByStatus") {
      return aiExpenseDraftsByStatusQueryMock(args);
    }
    if (functionRef === "receiptAnalysisJobs.queries.listActiveJobs") {
      return [];
    }
    if (functionRef === "entryFavorites.queries.listEntryFavorites") {
      return entryFavoritesQueryMock();
    }
    return undefined;
  },
  useQueries: (queries: Record<string, { query: string }>) =>
    Object.fromEntries(
      Object.entries(queries).map(([key, { query }]) => [
        key,
        query === "receiptAnalysisJobs.queries.listJobsByBatch" ? [] : null,
      ]),
    ),
  usePaginatedQuery: (functionRef: string, args?: unknown) => ({
    results:
      functionRef === "aiExpenseDrafts.queries.listByStatusPaginated"
        ? (aiExpenseDraftsByStatusQueryMock(args) ?? [])
        : [],
    status: "Exhausted",
    loadMore: vi.fn(),
    isLoading: false,
  }),
  useConvex: () => ({
    query: vi.fn().mockResolvedValue(null),
  }),
}));

export const categories = [
  { _id: "cat-food" as Id<"categories">, name: "食費", color: "#AAB7C4" },
  { _id: "cat-daily" as Id<"categories">, name: "日用品", color: "#A6B28B" },
];

beforeEach(() => {
  createExpenseEntriesMock.mockReset();
  createExpenseEntriesMock.mockImplementation(async (args: { items: unknown[] }) =>
    args.items.map((_, index) => `entry-created-${index + 1}`),
  );
  createIncomeEntryMock.mockReset();
  createIncomeEntryMock.mockResolvedValue(undefined);
  deleteExpenseEntryMock.mockReset();
  deleteExpenseEntryMock.mockResolvedValue(null);
  aiExpenseDraftsByStatusQueryMock.mockReset();
  aiExpenseDraftsByStatusQueryMock.mockReturnValue([]);
  entryFavoritesQueryMock.mockReset();
  entryFavoritesQueryMock.mockReturnValue(undefined);
  saveEntryFavoriteMock.mockReset();
  saveEntryFavoriteMock.mockResolvedValue("favorite-created");
});

export {
  aiExpenseDraftsByStatusQueryMock,
  createExpenseEntriesMock,
  createIncomeEntryMock,
  deleteExpenseEntryMock,
  entryFavoritesQueryMock,
  saveEntryFavoriteMock,
};
