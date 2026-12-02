import { useEffect, useRef, useState } from "react";
import type {
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { getReviewSubmitErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewValidation";
import { effectiveReviewMode } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";

/** レビューダイアログ内の開閉状態・ジャンプ・保存操作を管理する。 */
export function useReviewDialogController({
  dialogKey,
  form,
  items,
  required,
  onSubmit,
}: {
  dialogKey: string;
  form: ReviewFormValues;
  items: ReviewItemValues[];
  required: Array<{ target: string }>;
  onSubmit: (
    registerAfterUpdate: boolean,
    registrationModeOverride?: ReviewFormValues["registrationMode"],
  ) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [taxDetails, setTaxDetails] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState("");
  const sections = useRef(new Map<string, HTMLElement>());
  const pendingJump = useRef<string | null>(null);
  const lastDialogKey = useRef(dialogKey);
  const [resetDialogKey, setResetDialogKey] = useState(dialogKey);
  if (resetDialogKey !== dialogKey) {
    setResetDialogKey(dialogKey);
    setExpanded({});
    setTaxDetails({});
    setLocalError("");
  }

  const goTo = (target: string) => {
    setExpanded((current) => ({
      ...current,
      [target]: true,
    }));
    pendingJump.current = target;
  };
  useEffect(() => {
    if (lastDialogKey.current !== dialogKey) {
      lastDialogKey.current = dialogKey;
      pendingJump.current = null;
    }
    const target = pendingJump.current;
    if (target === null) return;
    pendingJump.current = null;
    const section = sections.current.get(target);
    if (section?.tagName === "DETAILS") section.setAttribute("open", "");
    section?.scrollIntoView?.({ block: "start", behavior: "instant" });
    const invalid = section?.querySelector<HTMLElement>(
      '[role="combobox"][aria-invalid="true"],input[aria-invalid="true"]:not([aria-hidden="true"])',
    );
    const field = section?.querySelector<HTMLElement>(
      'input:not([aria-hidden="true"]),[role="combobox"]',
    );
    (invalid ?? field ?? section)?.focus();
  });
  const register = (target: string) => (node: HTMLElement | null) => {
    if (node) sections.current.set(target, node);
    else sections.current.delete(target);
  };
  const toggleExpanded = (key: string) =>
    setExpanded((current) => ({ ...current, [key]: !current[key] }));
  const openExpanded = (key: string) => setExpanded((current) => ({ ...current, [key]: true }));
  const toggleDocument = (defaultOpen: boolean) =>
    setExpanded((current) => ({
      ...current,
      document: !(current.document ?? defaultOpen),
    }));
  const toggleTaxDetail = (itemId: string) =>
    setTaxDetails((current) => ({
      ...current,
      [itemId]: !current[itemId],
    }));
  const save = () => {
    const validation = getReviewSubmitErrorMessage(
      { ...form, registrationMode: effectiveReviewMode(form) },
      items,
    );
    if (validation) {
      setLocalError(validation);
      goTo(required[0]?.target ?? "basics");
      return;
    }
    setLocalError("");
    onSubmit(false, effectiveReviewMode(form));
  };

  return {
    expanded,
    goTo,
    localError,
    openExpanded,
    register,
    save,
    taxDetails,
    toggleDocument,
    toggleExpanded,
    toggleTaxDetail,
  };
}
