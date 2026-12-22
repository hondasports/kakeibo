import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useOutlet, type RouteObject } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NavigationPendingOutlet } from "./features/app-shell/components/NavigationPendingOutlet";
import {
  isAuthenticatedAppPath,
  PUBLIC_PATHS,
  shouldUseRouterBeforeAuth,
} from "./features/app-shell/lib/publicPaths";
import {
  MonthlySummaryRouteFallback,
  YearlySummaryRouteFallback,
  router,
  SummaryRouteFallback,
  ExpenseSearchRouteFallback,
} from "./router";

function NavigationPendingOutletProbe() {
  const outlet = useOutlet();
  return <NavigationPendingOutlet outlet={outlet} />;
}

describe("system admin route tree", () => {
  it("/adminはGroupRouteGuardのchildrenではなくtop-level siblingである", () => {
    const adminRoute = router.routes.find((route) => route.path === "/admin");
    const groupGuardRoute = router.routes.find((route) =>
      route.children?.some((child) => child.path === "/"),
    );

    expect(adminRoute?.children?.map((route) => route.path)).toEqual([
      undefined,
      "users",
      "users/:userId",
      "groups",
      "groups/:groupId",
      "audit-logs",
      "system-admins",
      "invitations",
      "group-deletion",
      "notifications",
    ]);
    expect(groupGuardRoute?.children?.some((route) => route.path === "/admin")).toBe(false);
  });
});

describe("service invitation accept route", () => {
  it("/invitations/accept は GroupRouteGuard の外（top-level）にあり、未所属の人でも開ける", () => {
    const acceptRoute = router.routes.find((route) => route.path === "/invitations/accept");
    const groupGuardRoute = router.routes.find((route) =>
      route.children?.some((child) => child.path === "/"),
    );

    expect(acceptRoute).toBeDefined();
    expect(groupGuardRoute?.children?.some((route) => route.path === "/invitations/accept")).toBe(
      false,
    );
  });
});

describe("first entry route", () => {
  it("/welcome は GroupRouteGuard の配下にあり、top-level には置かない", () => {
    const groupGuardRoute = router.routes.find((route) =>
      route.children?.some((child) => child.path === "/"),
    );

    expect(groupGuardRoute?.children?.some((route) => route.path === "/welcome")).toBe(true);
    expect(router.routes.some((route) => route.path === "/welcome")).toBe(false);
  });
});

describe("guide route", () => {
  it("/guide のURLを残す", () => {
    const groupGuardRoute = router.routes.find((route) =>
      route.children?.some((child) => child.path === "/"),
    );

    expect(groupGuardRoute?.children?.some((route) => route.path === "/guide")).toBe(true);
  });
});

describe("monthly summary route", () => {
  it("月次サマリーのルートを登録している", () => {
    const monthlyRoute = router.routes
      .flatMap((route) => route.children ?? [])
      .find((route) => route.path === "/months/:month");

    expect(monthlyRoute).toMatchObject({ path: "/months/:month" });
    expect(monthlyRoute?.lazy).toEqual(expect.any(Function));
  });

  it("週次・月次・年次のルートfallbackを表示する", () => {
    render(
      <>
        <SummaryRouteFallback />
        <MonthlySummaryRouteFallback />
        <YearlySummaryRouteFallback />
        <ExpenseSearchRouteFallback />
      </>,
    );

    expect(screen.getByText("週次サマリーを読み込んでいます…")).toBeInTheDocument();
    expect(screen.getByText("月次サマリーを読み込んでいます…")).toBeInTheDocument();
    expect(screen.getByText("年次サマリーを読み込んでいます…")).toBeInTheDocument();
    expect(screen.getByText("履歴検索を読み込んでいます…")).toBeInTheDocument();
  });

  it("月次lazy遷移中は実ルーターのpending UIを表示する", async () => {
    let resolveLazy: () => void = () => undefined;
    const lazyReady = new Promise<void>((resolve) => {
      resolveLazy = resolve;
    });
    const testRouter = createMemoryRouter(
      [
        {
          element: <NavigationPendingOutletProbe />,
          children: [
            { path: "/", element: <div>ホーム</div> },
            {
              path: "/months/:month",
              lazy: async () => {
                await lazyReady;
                return { Component: () => <div>月次サマリー本体</div> };
              },
            },
          ],
        },
      ],
      { initialEntries: ["/"] },
    );

    render(<RouterProvider router={testRouter} />);
    expect(screen.getByText("ホーム")).toBeInTheDocument();

    let navigationPromise: Promise<void> | undefined;
    act(() => {
      navigationPromise = testRouter.navigate("/months/2026-08");
    });
    expect(await screen.findByText("月次サマリーを読み込んでいます…")).toBeInTheDocument();

    await act(async () => {
      resolveLazy();
      await navigationPromise;
    });
    expect(await screen.findByText("月次サマリー本体")).toBeInTheDocument();
  });

  it("年次lazy遷移中は実ルーターのpending UIを表示する", async () => {
    let resolveLazy: () => void = () => undefined;
    const lazyReady = new Promise<void>((resolve) => {
      resolveLazy = resolve;
    });
    const testRouter = createMemoryRouter(
      [
        {
          element: <NavigationPendingOutletProbe />,
          children: [
            { path: "/", element: <div>ホーム</div> },
            {
              path: "/years/:year",
              lazy: async () => {
                await lazyReady;
                return { Component: () => <div>年次サマリー本体</div> };
              },
            },
          ],
        },
      ],
      { initialEntries: ["/"] },
    );

    render(<RouterProvider router={testRouter} />);
    expect(screen.getByText("ホーム")).toBeInTheDocument();

    let navigationPromise: Promise<void> | undefined;
    act(() => {
      navigationPromise = testRouter.navigate("/years/2026");
    });
    expect(await screen.findByText("年次サマリーを読み込んでいます…")).toBeInTheDocument();

    await act(async () => {
      resolveLazy();
      await navigationPromise;
    });
    expect(await screen.findByText("年次サマリー本体")).toBeInTheDocument();
  });

  it("年次サマリーのルートを登録している", () => {
    const yearlyRoute = router.routes
      .flatMap((route) => route.children ?? [])
      .find((route) => route.path === "/years/:year");

    expect(yearlyRoute).toMatchObject({ path: "/years/:year" });
    expect(yearlyRoute?.lazy).toEqual(expect.any(Function));
  });

  it("週次・月次・年次のlazy routeが画面コンポーネントを返す", async () => {
    const routes = router.routes.flatMap((route) => route.children ?? []);
    const weeklyRoute = routes.find((route) => route.path === "/weeks/:weekStartDate");
    const monthlyRoute = routes.find((route) => route.path === "/months/:month");
    const yearlyRoute = routes.find((route) => route.path === "/years/:year");
    const searchRoute = routes.find((route) => route.path === "/search");

    if (
      !weeklyRoute ||
      typeof weeklyRoute.lazy !== "function" ||
      !monthlyRoute ||
      typeof monthlyRoute.lazy !== "function" ||
      !yearlyRoute ||
      typeof yearlyRoute.lazy !== "function" ||
      !searchRoute ||
      typeof searchRoute.lazy !== "function"
    ) {
      throw new Error("weekly/monthly/yearly/search lazy route is not configured");
    }

    await expect(weeklyRoute.lazy()).resolves.toEqual({ Component: expect.any(Function) });
    await expect(monthlyRoute.lazy()).resolves.toEqual({ Component: expect.any(Function) });
    await expect(yearlyRoute.lazy()).resolves.toEqual({ Component: expect.any(Function) });
    await expect(searchRoute.lazy()).resolves.toEqual({ Component: expect.any(Function) });
  });
});

function collectRoutePaths(routes: RouteObject[], parentPath = ""): string[] {
  const paths: string[] = [];
  for (const route of routes) {
    if (route.path === "*") continue;
    let currentPath = parentPath;
    if (route.path) {
      currentPath = route.path.startsWith("/")
        ? route.path
        : `${parentPath === "/" ? "" : parentPath}/${route.path}`;
    }
    if (!route.children || route.index || route.children.some((child) => child.index)) {
      if (currentPath) paths.push(currentPath);
    }
    if (route.children) {
      paths.push(...collectRoutePaths(route.children, currentPath));
    }
  }
  return paths;
}

function materializeSamplePath(routePath: string): string {
  return routePath
    .replace(":weekStartDate", "2026-01-05")
    .replace(":month", "2026-01")
    .replace(":year", "2026")
    .replace(":jobId", "job-1")
    .replace(":userId", "user-1")
    .replace(":groupId", "group-1");
}

describe("auth path coverage", () => {
  it("公開パス以外の登録済みルートはすべて認証対象パスとして扱われ、未ログインでルーターへ通らない", () => {
    const publicPathSet = new Set<string>(PUBLIC_PATHS);
    const routePaths = collectRoutePaths(router.routes).filter((path) => !publicPathSet.has(path));

    expect(routePaths).toContain("/export");
    for (const routePath of routePaths) {
      const samplePath = materializeSamplePath(routePath);
      expect(samplePath, `unsubstituted route param in ${routePath}`).not.toContain(":");
      expect(isAuthenticatedAppPath(samplePath), routePath).toBe(true);
      expect(shouldUseRouterBeforeAuth(samplePath), routePath).toBe(false);
    }
    // 負例: 定義外のURLは認証前404としてルーターへ渡す
    expect(isAuthenticatedAppPath("/unknown-page")).toBe(false);
    expect(shouldUseRouterBeforeAuth("/unknown-page")).toBe(true);
  });
});
