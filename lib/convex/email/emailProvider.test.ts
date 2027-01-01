import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailProviderError } from "../../email/model";
import { processEmailJob } from "../../usecase/email/processJob";
import type { EmailJobActionRunner } from "../../domain/email/runner";
import { createEmailSender } from "./emailSender";
import { getEmailProvider } from "./emailProvider";

const resendSend = vi.hoisted(() => vi.fn());

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resendSend };
  },
}));

const sendInput = {
  to: "test@example.com",
  from: "Suzumemo <noreply@example.com>",
  subject: "subject",
  html: "<p>body</p>",
  text: "body",
  idempotencyKey: "job-1",
};

const SECRET_KEY = "re_real_secret_value";
const SECRET_FROM = "Suzumemo <noreply@suzumemo.test>";

afterEach(() => {
  resendSend.mockReset();
  vi.unstubAllEnvs();
});

function stubEnv(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      vi.stubEnv(key, undefined as unknown as string);
      delete process.env[key];
    } else {
      vi.stubEnv(key, value);
    }
  }
}

async function expectConfigurationError(message?: RegExp) {
  const result = await getEmailProvider().send(sendInput);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error).toBeInstanceOf(EmailProviderError);
  expect(result.error.code).toBe("configuration_error");
  expect(result.error.retryable).toBe(false);
  expect(result.error.message).not.toContain(SECRET_KEY);
  expect(result.error.message).not.toContain(SECRET_FROM);
  if (message) expect(result.error.message).toMatch(message);
}

describe("getEmailProvider", () => {
  it("APP_ENV=development のときだけ mock を返す", async () => {
    stubEnv({ APP_ENV: "development", RESEND_API_KEY: undefined, RESEND_FROM_ADDRESS: undefined });
    const result = await getEmailProvider().send(sendInput);
    expect(result).toEqual({ ok: true, providerMessageId: "mock-job-1" });
  });

  it("APP_ENV=development では Resend の設定があっても実送信しない", async () => {
    stubEnv({
      APP_ENV: "development",
      RESEND_API_KEY: SECRET_KEY,
      RESEND_FROM_ADDRESS: SECRET_FROM,
    });
    const result = await getEmailProvider().send(sendInput);
    expect(result).toEqual({ ok: true, providerMessageId: "mock-job-1" });
  });

  it.each([undefined, "", "prod", "Production", "preview", " development"])(
    "APP_ENV が未設定・不正値(%j)のときは mock にせず configuration_error を返す",
    async (appEnv) => {
      stubEnv({ APP_ENV: appEnv, RESEND_API_KEY: SECRET_KEY, RESEND_FROM_ADDRESS: SECRET_FROM });
      await expectConfigurationError(/APP_ENV/);
    },
  );

  it.each([
    ["RESEND_API_KEY 未設定", undefined, SECRET_FROM, /RESEND_API_KEY/],
    ["RESEND_API_KEY 空", "", SECRET_FROM, /RESEND_API_KEY/],
    ["RESEND_API_KEY 空白のみ", "   ", SECRET_FROM, /RESEND_API_KEY/],
    ["RESEND_API_KEY placeholder", "re_change_me", SECRET_FROM, /RESEND_API_KEY/],
    ["RESEND_FROM_ADDRESS 未設定", SECRET_KEY, undefined, /RESEND_FROM_ADDRESS/],
    ["RESEND_FROM_ADDRESS 空", SECRET_KEY, "", /RESEND_FROM_ADDRESS/],
    ["RESEND_FROM_ADDRESS 空白のみ", SECRET_KEY, " \t", /RESEND_FROM_ADDRESS/],
    ["RESEND_FROM_ADDRESS placeholder", SECRET_KEY, "re_change_me", /RESEND_FROM_ADDRESS/],
  ])(
    "production で %s のときは mock にせず configuration_error を返す",
    async (_, apiKey, from, name) => {
      stubEnv({ APP_ENV: "production", RESEND_API_KEY: apiKey, RESEND_FROM_ADDRESS: from });
      await expectConfigurationError(name);
    },
  );

  it("production で Resend が設定済みなら、設定した from と宛先で Resend に送る", async () => {
    resendSend.mockResolvedValue({ data: { id: "resend-msg-1" }, error: null });
    stubEnv({
      APP_ENV: "production",
      RESEND_API_KEY: SECRET_KEY,
      RESEND_FROM_ADDRESS: SECRET_FROM,
    });

    const result = await getEmailProvider().send(sendInput);

    expect(result).toEqual({ ok: true, providerMessageId: "resend-msg-1" });
    expect(resendSend).toHaveBeenCalledWith(
      expect.objectContaining({
        from: SECRET_FROM,
        to: sendInput.to,
        subject: sendInput.subject,
      }),
      { idempotencyKey: sendInput.idempotencyKey },
    );
  });
});

describe("メールジョブの最終状態（provider の設定不備）", () => {
  it.each([
    ["APP_ENV 未設定", { APP_ENV: undefined }],
    [
      "production で RESEND_API_KEY が placeholder",
      { APP_ENV: "production", RESEND_API_KEY: "re_change_me", RESEND_FROM_ADDRESS: SECRET_FROM },
    ],
  ])("%s ではジョブが sent にならず configuration_error の failed で終わる", async (_, env) => {
    stubEnv({ APP_BASE_URL: "https://suzumemo.test", ...env });
    const runner: EmailJobActionRunner = {
      getJob: vi.fn().mockResolvedValue({
        id: "job-1",
        status: "queued",
        normalizedRecipientEmail: "test@example.com",
        recipientEmail: "test@example.com",
        templateType: "email_delivery_test",
        payloadJson: JSON.stringify({ to: "test@example.com" }),
        attemptCount: 0,
      }),
      findSuppression: vi.fn().mockResolvedValue(null),
      getNotificationDeliveryDecision: vi.fn().mockResolvedValue({ enabled: true }),
      claimJobForSend: vi.fn().mockResolvedValue({ id: "job-1", status: "processing" }),
      markJobSent: vi.fn().mockResolvedValue(undefined),
      markJobRetrying: vi.fn().mockResolvedValue(undefined),
      markJobTerminal: vi.fn().mockResolvedValue(undefined),
    };
    const scheduler = {
      scheduleProcessJob: vi.fn().mockResolvedValue(undefined),
      scheduleCleanup: vi.fn().mockResolvedValue(undefined),
    };

    await processEmailJob(
      { runner, sender: createEmailSender(), scheduler, now: () => 5000 },
      { jobId: "job-1" },
    );

    expect(runner.markJobSent).not.toHaveBeenCalled();
    expect(runner.markJobRetrying).not.toHaveBeenCalled();
    expect(runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed", errorCode: "configuration_error" }),
    );
  });
});
