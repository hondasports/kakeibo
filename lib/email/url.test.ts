import { afterEach, describe, expect, it, vi } from "vitest";
import { buildEmailUrl, getAppBaseUrl } from "./url";

describe("getAppBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("APP_BASE_URL が設定されていれば末尾スラッシュを除いて返す", () => {
    vi.stubEnv("APP_BASE_URL", "https://example.com/");
    vi.stubEnv("APP_ENV", "production");
    expect(getAppBaseUrl()).toBe("https://example.com");
  });

  it("APP_ENV=production で未設定なら例外にする", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("APP_ENV", "production");
    expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");
  });

  it("APP_ENV=development かつローカル開発なら未設定でも localhost にフォールバックする", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "");
    expect(getAppBaseUrl()).toBe("http://localhost:5173");

    vi.stubEnv("APP_DISPLAY_ENV", "development");
    expect(getAppBaseUrl()).toBe("http://localhost:5173");
  });

  it("Preview（APP_ENV=development かつ APP_DISPLAY_ENV=preview）で APP_BASE_URL 未設定は fail-closed で例外にする", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "preview");
    expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");

    vi.stubEnv("APP_DISPLAY_ENV", "production");
    expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");
  });

  it("APP_ENV 不正値・空・未設定かつ APP_BASE_URL 未設定は fail-closed で例外にする", () => {
    vi.stubEnv("APP_BASE_URL", "   ");
    vi.stubEnv("APP_ENV", "preview");
    expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");

    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("APP_ENV", "");
    expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");

    const previousAppEnv = process.env.APP_ENV;
    delete process.env.APP_ENV;
    try {
      expect(() => getAppBaseUrl()).toThrow("APP_BASE_URL");
    } finally {
      if (previousAppEnv !== undefined) process.env.APP_ENV = previousAppEnv;
    }
  });
});

describe("buildEmailUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("baseとpathを結合する", () => {
    vi.stubEnv("APP_BASE_URL", "https://example.com");
    vi.stubEnv("APP_ENV", "development");
    expect(buildEmailUrl("/invitations/abc")).toBe("https://example.com/invitations/abc");
    expect(buildEmailUrl("invitations/abc")).toBe("https://example.com/invitations/abc");
  });
});
