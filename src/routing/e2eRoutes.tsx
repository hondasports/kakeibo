import { api } from "../../convex/_generated/api";
import { useState } from "react";
import { Box, Button, Stack, TextField } from "@mui/material";
import { useAuth } from "@clerk/react";
import { useMutation, useQuery } from "convex/react";
import type { RouteObject } from "react-router-dom";
import type { Id } from "../../convex/_generated/dataModel";
import { AiExpenseQueuePanel, AiExpenseQueuePanelProvider } from "../features/ai-expense-queue";
import {
  QueuePanelActive,
  QueuePanelDialogs,
  QueuePanelHeader,
  QueuePanelRegistered,
} from "../features/ai-expense-queue";
import {
  devAiExpenseQueueCategories,
  devAiExpenseQueueItems,
  devAiExpenseReviewDraftItems,
  devAiExpenseReviewDrafts,
  devAiExpenseSecondReviewQueueItem,
  devAiExpenseTotalOnlyQueueItem,
} from "./e2eFixtures";
import { GroupInvitationProfileForm } from "../features/group-admin";

export function shouldEnableE2eRoutes() {
  // Vercel release candidate E2E は Clerk サインインのため最初に `/` を開き、
  // その後 `/__e2e__/...` へ遷移する。ルート登録はモジュール読み込み時に
  // 一度だけ行われるため、初期 pathname では登録可否を判定できない。
  return import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_ROUTES === "1";
}

function E2eAiExpenseQueuePage() {
  const params = new URLSearchParams(window.location.search);
  const includesReviewItems = params.get("withItems") === "1";
  const includesTotalOnly = params.get("totalOnly") === "1";
  const initialItems = includesTotalOnly
    ? [...devAiExpenseQueueItems, devAiExpenseTotalOnlyQueueItem]
    : devAiExpenseQueueItems;
  const [items, setItems] = useState(initialItems);

  return (
    <AiExpenseQueuePanel
      categories={devAiExpenseQueueCategories}
      initialItems={items}
      initialReviewDrafts={devAiExpenseReviewDrafts}
      initialReviewDraftItems={includesReviewItems ? devAiExpenseReviewDraftItems : {}}
      onReviewSubmit={(draftId, values, registerAfterUpdate) => {
        setItems((current) =>
          current.map((item) =>
            item.id === draftId
              ? {
                  ...item,
                  status: registerAfterUpdate ? "registered" : "ready",
                  documentType: values.documentType,
                  title: values.shopName,
                  amountYen: values.amountYen,
                  registrationMode: values.registrationMode,
                  reviewReasons: [],
                }
              : item,
          ),
        );
        return {
          status: registerAfterUpdate ? "registered" : "ready",
          reviewReasons: [],
        };
      }}
    />
  );
}

/** Issue #400 / #401 E2E: 入力ワークベンチの DOM/CSS 契約を検証する */
function E2eInputWorkbenchPage() {
  const params = new URLSearchParams(window.location.search);
  const baseItems =
    params.get("review") === "2"
      ? [...devAiExpenseQueueItems, devAiExpenseSecondReviewQueueItem]
      : devAiExpenseQueueItems;
  const initialItems =
    params.get("registered") === "0"
      ? baseItems.filter((item) => item.status !== "registered")
      : baseItems;

  return (
    <Box className="app-main" sx={{ minWidth: 0, maxWidth: "100%" }}>
      <AiExpenseQueuePanelProvider
        categories={devAiExpenseQueueCategories}
        initialItems={initialItems}
      >
        <Box className="input-workbench-container">
          <Box className="input-workbench input-workbench--expense">
            <QueuePanelHeader
              className="input-workbench-queue-header ai-expense-queue"
              component="section"
            />
            <QueuePanelActive className="input-workbench-queue-active input-workbench-queue-block" />
            <form
              className="input-workbench-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
              }}
            >
              <Stack spacing={2} sx={{ maxWidth: "100%", minWidth: 0 }}>
                <TextField autoComplete="off" label="店舗名 / 支払先" name="shopName" />
                <Button type="submit" variant="contained">
                  保存する
                </Button>
              </Stack>
            </form>
            <QueuePanelRegistered className="input-workbench-queue-registered input-workbench-queue-block" />
            <QueuePanelDialogs categories={devAiExpenseQueueCategories} />
          </Box>
        </Box>
      </AiExpenseQueuePanelProvider>
    </Box>
  );
}

function E2eGroupInvitationProfileFormPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  return (
    <Box className="app-main" sx={{ minWidth: 0, maxWidth: "100%" }}>
      <GroupInvitationProfileForm
        firstName={firstName}
        firstNameError=""
        isCompletingInvitation={false}
        lastName={lastName}
        lastNameError=""
        missingProfileFields={["firstName", "lastName"]}
        onFirstNameChange={setFirstName}
        onLastNameChange={setLastName}
        onProfileDetailsSubmit={(event) => {
          event.preventDefault();
        }}
      />
    </Box>
  );
}

type RegisterExpenseEntriesResult = {
  registeredDraftIds: Id<"aiExpenseDrafts">[];
  createdExpenseEntryIds: Id<"expenseEntries">[];
  alreadyRegisteredDraftIds: Id<"aiExpenseDrafts">[];
};

function useE2eRegisterReadiness() {
  const { isLoaded, isSignedIn } = useAuth();
  const enabled = isLoaded && isSignedIn ? {} : ("skip" as const);
  const categories = useQuery(api.categories.queries.listActive, enabled);
  const group = useQuery(api.groups.queries.getMyGroup, enabled);
  const authenticatedUserId = useQuery(api.users.queries.getAuthenticatedUserId, enabled);
  const isAuthReady = isLoaded && isSignedIn;
  const isConvexReady =
    categories !== undefined && group !== undefined && authenticatedUserId !== undefined;
  return {
    group,
    authenticatedUserId,
    isAuthReady,
    isConvexReady,
    isReady: isAuthReady && isConvexReady,
  };
}

function useRegisterExpenseEntries(draftId: string | null, isReady: boolean) {
  const [result, setResult] = useState<RegisterExpenseEntriesResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const registerMutation = useMutation(
    api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries,
  );

  const handleRegister = async () => {
    if (!isReady) {
      setError("authentication or convex connection is not ready yet");
      return;
    }
    if (!draftId) {
      setError("draftId query param is required");
      return;
    }
    try {
      setError(null);
      setIsLoading(true);
      const res = await registerMutation({
        draftIds: [draftId as Id<"aiExpenseDrafts">],
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };
  return { result, error, isLoading, handleRegister };
}

function E2eRegisterStatus({
  isAuthReady,
  isConvexReady,
  authenticatedUserId,
  groupId,
  draftId,
}: {
  isAuthReady: boolean;
  isConvexReady: boolean;
  authenticatedUserId: string | null | undefined;
  groupId: string | undefined;
  draftId: string | null;
}) {
  return (
    <>
      <p data-testid="auth-status">{isAuthReady ? "ready" : "loading"}</p>
      <p data-testid="convex-status">{isConvexReady ? "ready" : "loading"}</p>
      <p data-testid="current-user-id">{authenticatedUserId ?? ""}</p>
      <p data-testid="current-group-id">{groupId ?? ""}</p>
      <p data-testid="draft-id">{draftId ?? ""}</p>
    </>
  );
}

function E2eRegisterResult({ result }: { result: RegisterExpenseEntriesResult }) {
  return (
    <div style={{ marginTop: "1rem" }} data-testid="result">
      <h2>Result:</h2>
      <dl>
        <dt>registeredDraftCount</dt>
        <dd data-testid="registered-draft-count">{result.registeredDraftIds.length}</dd>
        <dt>createdExpenseEntryCount</dt>
        <dd data-testid="created-entry-count">{result.createdExpenseEntryIds.length}</dd>
        <dt>createdExpenseEntryIds</dt>
        <dd data-testid="created-entry-ids">{result.createdExpenseEntryIds.join(",")}</dd>
      </dl>
      <pre>{JSON.stringify(result, null, 2)}</pre>
    </div>
  );
}

/**
 * Issue #179 E2Eテスト用ページ
 * registerReadyDraftsAsExpenseEntries を使ってexpenseEntriesに登録するテスト用
 */
function E2eRegisterAsExpenseEntriesPage() {
  const draftId = new URLSearchParams(window.location.search).get("draftId");
  const readiness = useE2eRegisterReadiness();
  const { result, error, isLoading, handleRegister } = useRegisterExpenseEntries(
    draftId,
    readiness.isReady,
  );

  return (
    <div style={{ padding: "2rem" }}>
      <h1>Issue #179 E2E Test: Register as Expense Entries</h1>
      <E2eRegisterStatus
        isAuthReady={readiness.isAuthReady}
        isConvexReady={readiness.isConvexReady}
        authenticatedUserId={readiness.authenticatedUserId}
        groupId={readiness.group?._id}
        draftId={draftId}
      />
      <button onClick={handleRegister} type="button" disabled={isLoading || !readiness.isReady}>
        {isLoading ? "登録中..." : "下書きをexpenseEntriesに登録"}
      </button>
      {error && (
        <div style={{ color: "#B85A4C", marginTop: "1rem" }} data-testid="error">
          Error: {error}
        </div>
      )}
      {result && <E2eRegisterResult result={result} />}
    </div>
  );
}

export const e2eRoutes: RouteObject[] = [
  {
    path: "/__e2e__/ai-expense-queue",
    element: <E2eAiExpenseQueuePage />,
  },
  {
    path: "/__e2e__/input-workbench",
    element: <E2eInputWorkbenchPage />,
  },
  {
    path: "/__e2e__/group-invitation-profile-form",
    element: <E2eGroupInvitationProfileFormPage />,
  },
  {
    path: "/__e2e__/ai-expense-queue-expense-entries",
    element: <E2eRegisterAsExpenseEntriesPage />,
  },
];
