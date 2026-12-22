/**
 * LINE リッチメニュー適用クライアント（infrastructure adapter）。
 * scripts/apply-line-rich-menu.ts から直接利用される運用ツール。
 */
import { APP_ENV_INVALID_MESSAGE, parseKnownAppEnv } from "../../domain/common/appEnv";
import { LINE_PROVIDER_TIMEOUT_MS } from "../../domain/lineMessaging/limits";
import { getLineIntegrationMode } from "../lineLink/lineIntegrationConfig";
import {
  LINE_RICH_MENU_NAME,
  buildLineRichMenuObject,
  validateLineRichMenuImage,
  type LineRichMenuObject,
} from "../../domain/lineSummary/richMenu";

const LINE_RICH_MENU_CREATE_ENDPOINT = "https://api.line.me/v2/bot/richmenu";
const LINE_RICH_MENU_LIST_ENDPOINT = "https://api.line.me/v2/bot/richmenu/list";
const LINE_RICH_MENU_CONTENT_ENDPOINT = "https://api-data.line.me/v2/bot/richmenu";
const LINE_RICH_MENU_DEFAULT_ENDPOINT = "https://api.line.me/v2/bot/user/all/richmenu";
const MOCK_LINE_RICH_MENU_ID = "mock-rich-menu-id";

export type LineFetch = typeof fetch;

type ApplyLineRichMenuResult = {
  dryRun: boolean;
  mode: "dry-run" | "mock" | "real";
  richMenuId: string | null;
  menu: LineRichMenuObject;
};

type ApplyLineRichMenuOptions = {
  imageBytes: Uint8Array;
  dryRun?: boolean;
  fetchImpl?: LineFetch;
};

function toRequestBody(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function providerRejected(): Error {
  return new Error("LINE messaging provider rejected the rich menu");
}

function providerUnavailable(): Error {
  return new Error("LINE messaging provider is unavailable");
}

function readAccessToken(): string {
  const accessToken = process.env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN;
  if (!accessToken) throw new Error("LINE messaging integration is unavailable");
  return accessToken;
}

function assertApplyAllowed(dryRun: boolean): void {
  if (dryRun) return;
  // 実 apply は development と明示された環境のみ許可する（deny-list にしない）
  const appEnv = parseKnownAppEnv(process.env.APP_ENV);
  if (appEnv === undefined) throw new Error(APP_ENV_INVALID_MESSAGE);
  if (appEnv === "production") {
    throw new Error("LINE rich menu apply is not available in production");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readRichMenuId(payload: unknown): string {
  if (!isRecord(payload) || typeof payload.richMenuId !== "string") {
    throw providerRejected();
  }
  if (payload.richMenuId.length === 0 || payload.richMenuId.length > 256) {
    throw providerRejected();
  }
  return payload.richMenuId;
}

function readListedMenus(payload: unknown): Array<{ richMenuId: string; name: string }> {
  if (!isRecord(payload) || !Array.isArray(payload.richmenus)) {
    throw providerRejected();
  }
  return payload.richmenus.flatMap((item) => {
    if (!isRecord(item) || typeof item.richMenuId !== "string" || typeof item.name !== "string") {
      return [];
    }
    return [{ richMenuId: item.richMenuId, name: item.name }];
  });
}

async function lineRequest(
  fetchImpl: LineFetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(LINE_PROVIDER_TIMEOUT_MS),
    });
  } catch {
    throw providerUnavailable();
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw providerRejected();
  }
}

async function createRichMenu(
  fetchImpl: LineFetch,
  jsonHeaders: Record<string, string>,
  menu: LineRichMenuObject,
): Promise<string> {
  const created = await lineRequest(fetchImpl, LINE_RICH_MENU_CREATE_ENDPOINT, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(menu),
  });
  if (!created.ok) throw providerRejected();
  return readRichMenuId(await readJson(created));
}

async function uploadRichMenuImage(
  fetchImpl: LineFetch,
  accessToken: string,
  richMenuId: string,
  imageBytes: Uint8Array,
): Promise<void> {
  const uploaded = await lineRequest(
    fetchImpl,
    `${LINE_RICH_MENU_CONTENT_ENDPOINT}/${richMenuId}/content`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "image/png",
      },
      body: toRequestBody(imageBytes),
    },
  );
  if (!uploaded.ok) throw providerRejected();
}

async function setDefaultRichMenu(
  fetchImpl: LineFetch,
  accessToken: string,
  richMenuId: string,
): Promise<void> {
  const setDefault = await lineRequest(
    fetchImpl,
    `${LINE_RICH_MENU_DEFAULT_ENDPOINT}/${richMenuId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!setDefault.ok) throw providerRejected();
}

async function deleteStaleRichMenus(
  fetchImpl: LineFetch,
  accessToken: string,
  activeRichMenuId: string,
): Promise<void> {
  const listed = await lineRequest(fetchImpl, LINE_RICH_MENU_LIST_ENDPOINT, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listed.ok) throw providerRejected();
  const staleMenus = readListedMenus(await readJson(listed)).filter(
    (item) => item.name === LINE_RICH_MENU_NAME && item.richMenuId !== activeRichMenuId,
  );
  for (const stale of staleMenus) {
    const deleted = await lineRequest(
      fetchImpl,
      `${LINE_RICH_MENU_CREATE_ENDPOINT}/${stale.richMenuId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!deleted.ok) throw providerRejected();
  }
}

/** 実環境へリッチメニューを作成し、画像設定・デフォルト化・stale掃除まで行う。 */
async function applyRichMenuToProvider(
  fetchImpl: LineFetch,
  accessToken: string,
  menu: LineRichMenuObject,
  imageBytes: Uint8Array,
): Promise<string> {
  const jsonHeaders = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
  const richMenuId = await createRichMenu(fetchImpl, jsonHeaders, menu);
  await uploadRichMenuImage(fetchImpl, accessToken, richMenuId, imageBytes);
  await setDefaultRichMenu(fetchImpl, accessToken, richMenuId);
  await deleteStaleRichMenus(fetchImpl, accessToken, richMenuId);
  return richMenuId;
}

export async function applyLineDefaultRichMenu(
  options: ApplyLineRichMenuOptions,
): Promise<ApplyLineRichMenuResult> {
  validateLineRichMenuImage(options.imageBytes);
  const dryRun = options.dryRun === true;
  assertApplyAllowed(dryRun);
  const menu = buildLineRichMenuObject();

  if (dryRun) {
    return { dryRun: true, mode: "dry-run", richMenuId: null, menu };
  }

  const mode = getLineIntegrationMode();
  if (mode === "mock") {
    return { dryRun: false, mode: "mock", richMenuId: MOCK_LINE_RICH_MENU_ID, menu };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const accessToken = readAccessToken();
  const richMenuId = await applyRichMenuToProvider(
    fetchImpl,
    accessToken,
    menu,
    options.imageBytes,
  );
  return { dryRun: false, mode: "real", richMenuId, menu };
}
