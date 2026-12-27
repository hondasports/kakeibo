import { expect, test } from "@playwright/test";

const allowedPorts = new Set([
  process.env.LAB_VITE_PORT ?? "5180",
  process.env.LAB_CONVEX_API_PORT ?? "3220",
  process.env.LAB_CONVEX_SITE_PORT ?? "3221",
]);
const convexApiPort = process.env.LAB_CONVEX_API_PORT ?? "3220";

test("@lab @isolation fixture と会話中の通信は Lab の loopback port に限られる", async ({
  page,
}) => {
  const disallowedRequests: string[] = [];
  const disallowedSockets: string[] = [];
  const observedConvexSockets: string[] = [];

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.protocol !== "http:" ||
      !["127.0.0.1", "localhost"].includes(url.hostname) ||
      !allowedPorts.has(url.port)
    ) {
      disallowedRequests.push(`${request.method()} ${url.origin}${url.pathname}`);
    }
  });
  page.on("websocket", (socket) => {
    const url = new URL(socket.url());
    if (
      url.protocol !== "ws:" ||
      !["127.0.0.1", "localhost"].includes(url.hostname) ||
      !allowedPorts.has(url.port)
    ) {
      disallowedSockets.push(`${url.protocol}//${url.host}${url.pathname}`);
    } else if (url.port === convexApiPort) {
      observedConvexSockets.push(`${url.protocol}//${url.host}${url.pathname}`);
    }
  });

  await page.goto("/");
  // The fixture and question selectors are exercised here so this checks the
  // real Lab data/session path instead of only proving that Vite rendered HTML.
  const loadFixture = page.getByTestId("review-load-fixture");
  await expect(loadFixture).toBeEnabled();
  await loadFixture.click();
  await expect(page.getByTestId("review-question")).toBeVisible();
  await page.getByTestId("review-chat-input").fill("そう。あとパンは食費で、朝ごはん用とメモして");
  await page.getByTestId("review-send").click();
  await expect(page.getByTestId("review-category-detergent-02")).toHaveValue("household");
  await expect(page.getByTestId("review-category-bread-03")).toHaveValue("food");
  await expect(page.getByTestId("review-memo-bread-03")).toHaveValue("朝ごはん用");
  await expect(page.getByTestId("review-undo")).toBeEnabled();
  await expect.poll(() => observedConvexSockets.length).toBeGreaterThan(0);
  await expect.poll(() => disallowedRequests).toEqual([]);
  expect(disallowedSockets).toEqual([]);
});
