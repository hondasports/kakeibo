export const RECEIPT_CHAT_LAB_PATH = "/settings/receipt-chat-lab";

export function resolveReceiptChatLabMode(development: boolean, vercelEnvironment?: string) {
  if (development) return "live";
  return vercelEnvironment === "preview" ? "sample" : "disabled";
}

export const receiptChatLabMode = resolveReceiptChatLabMode(
  import.meta.env.DEV,
  import.meta.env.VITE_RECEIPT_CHAT_VERCEL_ENV,
);
export const receiptChatLabEnabled = receiptChatLabMode !== "disabled";
