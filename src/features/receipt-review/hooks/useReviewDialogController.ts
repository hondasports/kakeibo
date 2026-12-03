import { useEffect, useRef, useState } from "react";
import type {
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { getReviewSubmitErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewValidation";
import { effectiveReviewMode } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";

/** ダイアログ切替時に開閉状態とローカルエラーを初期化する。 */
function useReviewDialogDisclosure(dialogKey: string) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [taxDetails, setTaxDetails] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState("");
  const [resetDialogKey, setResetDialogKey] = useState(dialogKey);
  if (resetDialogKey !== dialogKey) {
    setResetDialogKey(dialogKey);
    setExpanded({});
    setTaxDetails({});
    setLocalError("");
  }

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

  return {
    expanded,
    localError,
    openExpanded,
    setLocalError,
    taxDetails,
    toggleDocument,
    toggleExpanded,
    toggleTaxDetail,
  };
}

/** 対象セクションを開き、描画後にinvalid fieldへfocusを移す。 */
function useReviewSectionJump(dialogKey: string) {
  const sections = useRef(new Map<string, HTMLElement>());
  const pendingJump = useRef<string | null>(null);
  const lastDialogKey = useRef(dialogKey);

  const goTo = (target: string) => {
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

  return { goTo, register };
}

/** 入力を検証し、エラー時は該当セクションへ移動、正常時は保存する。 */
function submitValidatedDialogForm({
  form,
  goTo,
  items,
  onSubmit,
  required,
  setLocalError,
}: {
  form: ReviewFormValues;
  goTo: (target: string) => void;
  items: ReviewItemValues[];
  onSubmit: (
    registerAfterUpdate: boolean,
    registrationModeOverride?: ReviewFormValues["registrationMode"],
  ) => void;
  required: Array<{ target: string }>;
  setLocalError: (message: string) => void;
}) {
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
}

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
  const disclosure = useReviewDialogDisclosure(dialogKey);
  const { goTo: queueJump, register } = useReviewSectionJump(dialogKey);
  const { setLocalError } = disclosure;

  const goTo = (target: string) => {
    disclosure.openExpanded(target);
    queueJump(target);
  };
  const save = () =>
    submitValidatedDialogForm({ form, goTo, items, onSubmit, required, setLocalError });

  return {
    expanded: disclosure.expanded,
    goTo,
    localError: disclosure.localError,
    openExpanded: disclosure.openExpanded,
    register,
    save,
    taxDetails: disclosure.taxDetails,
    toggleDocument: disclosure.toggleDocument,
    toggleExpanded: disclosure.toggleExpanded,
    toggleTaxDetail: disclosure.toggleTaxDetail,
  };
}
