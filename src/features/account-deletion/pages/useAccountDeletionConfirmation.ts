import { useState } from "react";

/** 退会実行に必要な確認入力と一致判定を管理する。 */
export function useAccountDeletionConfirmation(accountEmail: string) {
  const [confirmationText, setConfirmationText] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const normalizedEmail = confirmationEmail.trim().toLowerCase();
  const emailMatches = accountEmail === "" || normalizedEmail === accountEmail.toLowerCase();
  const canSubmit = confirmationText === "削除" && emailMatches;
  return {
    canSubmit,
    confirmationEmail,
    confirmationText,
    setConfirmationEmail,
    setConfirmationText,
  };
}
