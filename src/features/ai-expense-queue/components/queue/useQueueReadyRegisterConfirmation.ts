import { useState } from "react";

/** 一括登録の確認ダイアログ状態と二重実行防止を管理する。 */
export function useQueueReadyRegisterConfirmation({
  onRegisterReady,
  registrationIds,
}: {
  onRegisterReady: (itemIds?: string[]) => Promise<void>;
  registrationIds: string[] | undefined;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmInFlight, setConfirmInFlight] = useState(false);

  const handleConfirmRegister = async () => {
    if (confirmInFlight) {
      return;
    }
    setConfirmInFlight(true);
    try {
      await onRegisterReady(registrationIds);
      setConfirmOpen(false);
    } finally {
      setConfirmInFlight(false);
    }
  };

  return {
    confirmInFlight,
    confirmOpen,
    handleConfirmRegister,
    setConfirmOpen,
  };
}
