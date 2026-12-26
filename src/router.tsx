import { api } from "../convex/_generated/api";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";
import {
  AppLayout,
  GuidePage,
  MaintenancePage,
  MonthlySummaryRouteFallback,
  YearlySummaryRouteFallback,
  NotFoundPage,
  PrivacyPolicyPage,
  TermsPage,
  UpdatesPage,
} from "./features/app-shell";
import { DashboardPage } from "./features/dashboard";
import { FirstEntryPage } from "./features/first-run";
import { InputPage } from "./features/expense-entry";
import {
  GroupInvitationAcceptPage,
  ServiceInvitationAcceptPage,
  GroupDeletionStatusPage,
  GroupSelectPage,
  GroupSetupPage,
  useGroupMembership,
} from "./features/group-admin";
import { SettingsPage } from "./features/settings";
import { LineLinkCallbackPage } from "./features/settings/pages/LineLinkCallbackPage";
import { AccountDeletionPage, AccountDeletionStatusPage } from "./features/account-deletion";
import { SuzumemoLoadingState } from "./features/ui";
import { e2eRoutes, shouldEnableE2eRoutes } from "./routing/e2eRoutes";
import { useConvexAuth, useQuery } from "convex/react";
import {
  SystemAdminGroupDetailPage,
  SystemAdminGroupDeletionPage,
  SystemAdminGroupSearchPage,
  SystemAdminHomePage,
  SystemAdminInvitationsPage,
  SystemAdminAuditLogPage,
  SystemAdminManagementPage,
  SystemAdminNotificationSettingsPage,
  SystemAdminRouteGuard,
  SystemAdminUserDetailPage,
  SystemAdminUserSearchPage,
} from "./features/system-admin";
import { RECEIPT_CHAT_LAB_PATH, receiptChatLabEnabled } from "./features/receipt-chat-lab";
import { CURRENT_WEEK_INPUT_PATH } from "../lib/domain/common/appRoutes";

export function GroupRouteGuard() {
  const { hasGroups, needsSelection, isLoading } = useGroupMembership();
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const deletionStatus = useQuery(
    api.accountDeletion.getMyAccountDeletionStatus,
    isAuthenticated ? {} : "skip",
  );

  if (isAuthLoading || isLoading || (isAuthenticated && deletionStatus === undefined)) {
    return (
      <SuzumemoLoadingState
        label="グループ情報を確認中"
        message="グループ情報を確認しています。"
        variant="fullscreen"
      />
    );
  }

  if (deletionStatus !== null) {
    return <Navigate to="/settings/account/delete/status" replace />;
  }

  if (!hasGroups) {
    return <Navigate to="/group/setup" replace />;
  }

  if (needsSelection) {
    return <Navigate to="/group/select" replace />;
  }

  return <AppLayout />;
}

export function SummaryRouteFallback() {
  return (
    <SuzumemoLoadingState
      label="週次サマリーを読み込み中"
      message="週次サマリーを読み込んでいます…"
      variant="page"
    />
  );
}

export function ExpenseSearchRouteFallback() {
  return (
    <SuzumemoLoadingState
      label="履歴検索を読み込み中"
      message="履歴検索を読み込んでいます…"
      variant="page"
    />
  );
}

export { MonthlySummaryRouteFallback, YearlySummaryRouteFallback };

const appRoutes: RouteObject[] = [
  {
    path: "/",
    element: <DashboardPage />,
  },
  {
    path: "/welcome",
    element: <FirstEntryPage />,
  },
  {
    path: CURRENT_WEEK_INPUT_PATH,
    element: <InputPage />,
  },
  {
    path: "/weeks/:weekStartDate",
    HydrateFallback: SummaryRouteFallback,
    lazy: async () => {
      const { SummaryPage } = await import("./features/weekly-summary/pages/SummaryPage");
      return { Component: SummaryPage };
    },
  },
  {
    path: "/months/:month",
    HydrateFallback: MonthlySummaryRouteFallback,
    lazy: async () => {
      const { MonthlySummaryPage } =
        await import("./features/monthly-summary/pages/MonthlySummaryPage");
      return { Component: MonthlySummaryPage };
    },
  },
  {
    path: "/years/:year",
    HydrateFallback: YearlySummaryRouteFallback,
    lazy: async () => {
      const { YearlySummaryPage } =
        await import("./features/yearly-summary/pages/YearlySummaryPage");
      return { Component: YearlySummaryPage };
    },
  },
  {
    path: "/settings",
    element: <SettingsPage />,
  },
  {
    path: "/export",
    lazy: async () => {
      const { ExportPage } = await import("./features/export/pages/ExportPage");
      return { Component: ExportPage };
    },
  },
  {
    path: "/settings/line/callback",
    element: <LineLinkCallbackPage />,
  },
  {
    path: "/guide",
    element: <GuidePage />,
  },
  {
    path: "/search",
    HydrateFallback: ExpenseSearchRouteFallback,
    lazy: async () => {
      const { ExpenseSearchPage } =
        await import("./features/expense-search/pages/ExpenseSearchPage");
      return { Component: ExpenseSearchPage };
    },
  },
  {
    path: "/settings/account/delete",
    element: <AccountDeletionPage />,
  },
  {
    path: "/categories",
    element: <SettingsPage />,
  },
];

if (shouldEnableE2eRoutes()) {
  appRoutes.push(...e2eRoutes);
}

const labRoutes: RouteObject[] = receiptChatLabEnabled
  ? [
      {
        path: RECEIPT_CHAT_LAB_PATH,
        caseSensitive: true,
        lazy: async () => {
          const { ReceiptChatPage } =
            await import("./features/receipt-chat-lab/pages/ReceiptChatPage");
          return { Component: ReceiptChatPage };
        },
      },
    ]
  : [];

export const router = createBrowserRouter([
  ...labRoutes,
  {
    path: "/privacy",
    element: <PrivacyPolicyPage />,
  },
  {
    path: "/terms",
    element: <TermsPage />,
  },
  {
    path: "/maintenance",
    element: <MaintenancePage />,
  },
  {
    path: "/updates",
    element: <UpdatesPage />,
  },
  {
    path: "/group/setup",
    element: <GroupSetupPage />,
  },
  {
    path: "/group/select",
    element: <GroupSelectPage />,
  },
  {
    path: "/group/invitations/accept",
    element: <GroupInvitationAcceptPage />,
  },
  {
    path: "/invitations/accept",
    element: <ServiceInvitationAcceptPage />,
  },
  {
    path: "/settings/account/delete/status",
    element: <AccountDeletionStatusPage />,
  },
  {
    path: "/group/delete/status/:jobId",
    element: <GroupDeletionStatusPage />,
  },
  {
    path: "/admin",
    element: <SystemAdminRouteGuard />,
    children: [
      { index: true, element: <SystemAdminHomePage /> },
      { path: "users", element: <SystemAdminUserSearchPage /> },
      { path: "users/:userId", element: <SystemAdminUserDetailPage /> },
      { path: "groups", element: <SystemAdminGroupSearchPage /> },
      { path: "groups/:groupId", element: <SystemAdminGroupDetailPage /> },
      { path: "audit-logs", element: <SystemAdminAuditLogPage /> },
      { path: "system-admins", element: <SystemAdminManagementPage /> },
      { path: "invitations", element: <SystemAdminInvitationsPage /> },
      { path: "group-deletion", element: <SystemAdminGroupDeletionPage /> },
      { path: "notifications", element: <SystemAdminNotificationSettingsPage /> },
    ],
  },
  {
    element: <GroupRouteGuard />,
    children: appRoutes,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
