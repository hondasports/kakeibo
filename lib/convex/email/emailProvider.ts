import { Resend } from "resend";
import { APP_ENV_INVALID_MESSAGE, parseKnownAppEnv } from "../../domain/common/appEnv";
import { EmailProviderError, type EmailProvider } from "../../email/model";
import { createResendEmailProvider } from "../../email/providers/resendEmailProvider";

const RESEND_PLACEHOLDER_VALUE = "re_change_me";

function mockEmailProvider(): EmailProvider {
  return {
    async send({ idempotencyKey }) {
      return {
        ok: true,
        providerMessageId: `mock-${idempotencyKey}`,
      };
    },
  };
}

// 例外にするとジョブのactionごと落ちて processing のまま残るため、失敗の結果として返す。
function misconfiguredEmailProvider(message: string): EmailProvider {
  return {
    async send() {
      return {
        ok: false,
        error: new EmailProviderError("configuration_error", message, false, "resend"),
      };
    },
  };
}

function usableResendValue(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === "" || value === RESEND_PLACEHOLDER_VALUE) {
    return undefined;
  }
  return value;
}

export function getEmailProvider(): EmailProvider {
  const appEnv = parseKnownAppEnv(process.env.APP_ENV);
  if (appEnv === undefined) {
    return misconfiguredEmailProvider(APP_ENV_INVALID_MESSAGE);
  }
  if (appEnv === "development") {
    return mockEmailProvider();
  }

  const apiKey = usableResendValue(process.env.RESEND_API_KEY);
  const from = usableResendValue(process.env.RESEND_FROM_ADDRESS);
  if (apiKey === undefined || from === undefined) {
    const missing = [
      ...(apiKey === undefined ? ["RESEND_API_KEY"] : []),
      ...(from === undefined ? ["RESEND_FROM_ADDRESS"] : []),
    ];
    return misconfiguredEmailProvider(
      `${missing.join(" / ")} が未設定、または placeholder です。Convex の環境変数を設定してください`,
    );
  }

  const resend = new Resend(apiKey);
  return createResendEmailProvider({ from, sendEmail: resend.emails.send.bind(resend.emails) });
}
