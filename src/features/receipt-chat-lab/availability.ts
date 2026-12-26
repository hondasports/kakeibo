export const RECEIPT_CHAT_LAB_PATH = "/settings/receipt-chat-lab";

export function resolveReceiptChatLabMode(
  development: boolean,
  vercelEnvironment?: string,
  live?: string,
) {
  if (development) return "live";
  if (vercelEnvironment !== "preview") return "disabled";
  return live === "true" ? "live" : "sample";
}

export const receiptChatLabMode = resolveReceiptChatLabMode(
  import.meta.env.DEV,
  import.meta.env.VITE_RECEIPT_CHAT_VERCEL_ENV,
  import.meta.env.VITE_RECEIPT_CHAT_LAB_LIVE,
);
export const receiptChatLabEnabled = receiptChatLabMode !== "disabled";
