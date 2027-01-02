import { describe, expect, it } from "vitest";
import { classifyAiExpenseDraft } from "../../../lib/domain/aiExpenseDrafts/classification";
import { buildDraftReviewState } from "../../../lib/domain/aiExpenseDrafts/draftReviewState";
import { validateReadyDraftForRegistration } from "../../../lib/domain/aiExpenseDrafts/registration";
import {
  applyReceiptReviewBatch,
  buildReceiptReviewQuestion,
  undoReceiptReviewChange,
  validateReceiptReviewDraft,
  type ReceiptReviewDraft,
} from "./index";
import { receiptReviewFixtures } from "./fixtures";

describe("receipt review shared domain", () => {
  it("matches normal review classification, tax judgment and registration for the shared fixtures", () => {
    for (const draft of Object.values(receiptReviewFixtures)) {
      const classified = classifyAiExpenseDraft({
        ...draft,
        items: draft.items.map(({ itemName, amountYen, categoryId, lineType }) => ({
          itemName,
          amountYen,
          categoryId,
          lineType,
        })),
      });
      const review = buildDraftReviewState(
        {
          groupId: "receipt-review-assistant-lab",
          sourceType: "image_upload",
          status: "needs_review",
          createdAt: 0,
          updatedAt: 0,
          ...draft,
        },
        draft.items.map(({ id, ...item }) => ({
          ...item,
          id,
          groupId: "receipt-review-assistant-lab",
          draftId: "lab-draft",
          confidence: {},
          createdAt: 0,
          updatedAt: 0,
        })),
        {
          reasons: [
            ...new Set([
              ...classified.reviewReasons,
              ...draft.reviewReasons.filter(
                (reason) => reason === "user_confirmation_required" || reason === "parse_failed",
              ),
            ]),
          ],
          preserveUserConfirmation: true,
        },
      );
      const expected = {
        status: review.status,
        reviewReasons: review.reviewReasons,
        amountTax: { status: review.judgment.status, reasons: review.judgment.reasons },
        registration: validateReadyDraftForRegistration({
          status: review.status,
          date: draft.date,
          amountYen: draft.amountYen,
          categoryId: draft.categoryId,
        }),
      };
      expect(validateReceiptReviewDraft(draft)).toEqual(expected);
    }
  });

  it("applies every command kind with stable item IDs and emits actual before/after changes", () => {
    const draft = receiptReviewFixtures.ready;
    const result = applyReceiptReviewBatch(
      draft,
      {
        operationId: "op-1",
        expectedRevision: draft.revision,
        commands: [
          { type: "set_header", field: "shopName", value: "別の架空店" },
          { type: "set_item", itemId: "item-milk", field: "amountYen", value: 1100 },
          {
            type: "add_item",
            item: { id: "item-bread", itemName: "パン", amountYen: 100, categoryId: "food" },
          },
        ],
      },
      "assistant",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.revision).toBe(5);
    expect(result.draft.shopName).toBe("別の架空店");
    expect(result.draft.items.map((item) => [item.id, item.amountYen])).toEqual([
      ["item-milk", 1100],
      ["item-bread", 100],
    ]);
    expect(result.changes).toHaveLength(3);
    const removed = applyReceiptReviewBatch(
      result.draft,
      {
        operationId: "op-2",
        expectedRevision: result.draft.revision,
        commands: [{ type: "remove_item", itemId: "item-bread" }],
      },
      "user",
    );
    expect(removed.ok && removed.draft.items.map((item) => item.id)).toEqual(["item-milk"]);
    expect(draft.shopName).toBe("架空ストア");
  });

  it("rejects contradictory or invalid batches without publishing any partial changes", () => {
    const draft = receiptReviewFixtures.ready;
    const result = applyReceiptReviewBatch(
      draft,
      {
        operationId: "op-conflict",
        expectedRevision: draft.revision,
        commands: [
          { type: "set_header", field: "shopName", value: "途中の値" },
          { type: "set_header", field: "shopName", value: "矛盾する値" },
        ],
      },
      "assistant",
    );
    expect(result).toEqual({ ok: false, error: "invalid_command" });
    expect(draft.shopName).toBe("架空ストア");
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "unknown-command",
          expectedRevision: draft.revision,
          commands: [{ type: "execute", payload: "no" } as never],
        },
        "assistant",
      ),
    ).toEqual({ ok: false, error: "invalid_command" });
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "bad-id",
          expectedRevision: draft.revision,
          commands: [{ type: "set_item", itemId: " milk ", field: "amountYen", value: 1000 }],
        },
        "assistant",
      ),
    ).toEqual({ ok: false, error: "invalid_command" });
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "add-remove",
          expectedRevision: draft.revision,
          commands: [
            { type: "add_item", item: { id: "new-item", itemName: "パン", amountYen: 100 } },
            { type: "remove_item", itemId: "new-item" },
          ],
        },
        "assistant",
      ),
    ).toEqual({ ok: false, error: "invalid_command" });
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "update-remove",
          expectedRevision: draft.revision,
          commands: [
            { type: "set_item", itemId: "item-milk", field: "amountYen", value: 1000 },
            { type: "remove_item", itemId: "item-milk" },
          ],
        },
        "assistant",
      ),
    ).toEqual({ ok: false, error: "invalid_command" });
    expect(draft.items[0].amountYen).toBe(1200);
  });

  it("rejects stale revisions and ambiguous stable IDs", () => {
    const draft: ReceiptReviewDraft = {
      ...receiptReviewFixtures.ready,
      items: [...receiptReviewFixtures.ready.items, { ...receiptReviewFixtures.ready.items[0] }],
    };
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "old",
          expectedRevision: draft.revision - 1,
          commands: [{ type: "set_header", field: "shopName", value: "x" }],
        },
        "user",
      ),
    ).toEqual({ ok: false, error: "revision_conflict" });
    expect(
      applyReceiptReviewBatch(
        draft,
        {
          operationId: "dup-id",
          expectedRevision: draft.revision,
          commands: [{ type: "set_item", itemId: "item-milk", field: "itemName", value: "牛乳" }],
        },
        "user",
      ),
    ).toEqual({ ok: false, error: "ambiguous_target" });
  });

  it("uses stable IDs when two items have the same printed name", () => {
    const draft: ReceiptReviewDraft = {
      ...receiptReviewFixtures.ready,
      items: [
        { id: "milk-01", itemName: "牛乳", amountYen: 500, categoryId: "food" },
        { id: "milk-02", itemName: "牛乳", amountYen: 700, categoryId: "food" },
      ],
    };
    const result = applyReceiptReviewBatch(
      draft,
      {
        operationId: "same-name-target",
        expectedRevision: draft.revision,
        commands: [{ type: "set_item", itemId: "milk-02", field: "amountYen", value: 650 }],
      },
      "user",
    );
    expect(result.ok && result.draft.items.map(({ id, amountYen }) => [id, amountYen])).toEqual([
      ["milk-01", 500],
      ["milk-02", 650],
    ]);
  });

  it("undoes only the recorded AI change and preserves unrelated manual edits", () => {
    const initial = receiptReviewFixtures.ready;
    const aiResult = applyReceiptReviewBatch(
      initial,
      {
        operationId: "ai-1",
        expectedRevision: initial.revision,
        commands: [
          { type: "set_item", itemId: "item-milk", field: "categoryId", value: "household" },
        ],
      },
      "assistant",
    );
    expect(aiResult.ok).toBe(true);
    if (!aiResult.ok) return;
    const manualResult = applyReceiptReviewBatch(
      aiResult.draft,
      {
        operationId: "user-1",
        expectedRevision: aiResult.draft.revision,
        commands: [{ type: "set_header", field: "shopName", value: "手動修正店" }],
      },
      "user",
    );
    expect(manualResult.ok).toBe(true);
    if (!manualResult.ok) return;
    const undone = undoReceiptReviewChange(
      manualResult.draft,
      aiResult.changes,
      manualResult.draft.revision,
    );
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.draft.items[0].categoryId).toBe("food");
    expect(undone.draft.shopName).toBe("手動修正店");
    expect(
      undoReceiptReviewChange(
        manualResult.draft,
        aiResult.changes,
        manualResult.draft.revision - 1,
      ),
    ).toEqual({
      ok: false,
      error: "revision_conflict",
    });
  });

  it("keeps one unresolved question and stops after the draft is ready", () => {
    const draft = receiptReviewFixtures.lowConfidence;
    const question = buildReceiptReviewQuestion(draft);
    expect(question?.reason).toBe("low_confidence");
    expect(buildReceiptReviewQuestion(draft, question)).toEqual(question);
    const resolved = {
      ...draft,
      confidence: { ...draft.confidence, shopName: 0.99 },
      reviewReasons: [],
    };
    expect(buildReceiptReviewQuestion(resolved, question)).toBeNull();
  });

  it("clears low confidence after a confirmed user edit to that field", () => {
    const draft = receiptReviewFixtures.lowConfidence;
    const result = applyReceiptReviewBatch(
      draft,
      {
        operationId: "confirm-shop",
        expectedRevision: draft.revision,
        commands: [{ type: "set_header", field: "shopName", value: "確認済み店舗" }],
      },
      "user",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.confidence.shopName).toBe(1);
    expect(result.validation.reviewReasons).not.toContain("low_confidence");
  });

  it("targets the first unresolved item by stable ID for category questions", () => {
    const draft: ReceiptReviewDraft = {
      ...receiptReviewFixtures.ready,
      items: [
        { id: "soap-01", itemName: "洗剤A", amountYen: 300, categoryId: "household" },
        { id: "soap-02", itemName: "洗剤B", amountYen: 400 },
      ],
    };
    expect(buildReceiptReviewQuestion(draft)).toMatchObject({
      reason: "ambiguous_category",
      field: "categoryId",
      itemId: "soap-02",
    });
  });

  it("asks about detergent before missing shop, 10 yen mismatch or bread category", () => {
    const fixture = receiptReviewFixtures.categoryReview;
    expect(fixture.items.reduce((sum, item) => sum + item.amountYen, 0)).toBe(1790);
    expect(fixture.amountYen).toBe(1800);
    expect(buildReceiptReviewQuestion(fixture)).toMatchObject({
      reason: "ambiguous_category",
      field: "categoryId",
      itemId: "detergent-02",
    });
  });

  it("recomputes persisted review reasons through category, mismatch, shop and multi-category confirmation edits", () => {
    const initial = receiptReviewFixtures.categoryReview;
    const categorized = applyReceiptReviewBatch(
      initial,
      {
        operationId: "category-answer",
        expectedRevision: initial.revision,
        commands: [
          { type: "set_item", itemId: "detergent-02", field: "categoryId", value: "household" },
          { type: "set_item", itemId: "bread-03", field: "categoryId", value: "food" },
          { type: "set_item", itemId: "bread-03", field: "memo", value: "朝ごはん用" },
        ],
      },
      "assistant",
    );
    expect(categorized.ok).toBe(true);
    if (!categorized.ok) return;
    expect(categorized.validation.reviewReasons).not.toContain("ambiguous_category");
    expect(categorized.validation.reviewReasons).toContain("amount_mismatch");
    expect(buildReceiptReviewQuestion(categorized.draft)?.reason).toBe("amount_mismatch");

    const reconciled = applyReceiptReviewBatch(
      categorized.draft,
      {
        operationId: "manual-total-shop",
        expectedRevision: categorized.draft.revision,
        commands: [
          { type: "set_header", field: "amountYen", value: 1790 },
          { type: "set_header", field: "shopName", value: "架空ストア" },
        ],
      },
      "user",
    );
    expect(reconciled.ok).toBe(true);
    if (!reconciled.ok) return;
    expect(reconciled.validation.reviewReasons).toEqual(["multiple_categories"]);
    expect(buildReceiptReviewQuestion(reconciled.draft)?.field).toBe("multiCategoryConfirmed");

    const confirmed = applyReceiptReviewBatch(
      reconciled.draft,
      {
        operationId: "confirm-multiple-categories",
        expectedRevision: reconciled.draft.revision,
        commands: [{ type: "set_header", field: "multiCategoryConfirmed", value: true }],
      },
      "user",
    );
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    expect(confirmed.validation.status).toBe("ready");
    expect(confirmed.validation.reviewReasons).toEqual([]);
    expect(buildReceiptReviewQuestion(confirmed.draft)).toBeNull();

    // Changing an item category after multiCategoryConfirmed resets confirmation (f8).
    const recategorized = applyReceiptReviewBatch(
      confirmed.draft,
      {
        operationId: "change-category-after-confirm",
        expectedRevision: confirmed.draft.revision,
        commands: [{ type: "set_item", itemId: "bread-03", field: "categoryId", value: "other" }],
      },
      "user",
    );
    expect(recategorized.ok).toBe(true);
    if (!recategorized.ok) return;
    expect(recategorized.draft.multiCategoryConfirmed).toBe(false);
    expect(recategorized.validation.reviewReasons).toContain("multiple_categories");

    // Undoing that category change restores multiCategoryConfirmed back to true (f10).
    const undoneRecat = undoReceiptReviewChange(
      recategorized.draft,
      recategorized.changes,
      recategorized.draft.revision,
    );
    expect(undoneRecat.ok).toBe(true);
    if (!undoneRecat.ok) return;
    expect(undoneRecat.draft.multiCategoryConfirmed).toBe(true);
    expect(undoneRecat.validation.status).toBe("ready");

    // Assistant source cannot directly set multiCategoryConfirmed.
    const assistantConfirmAttempt = applyReceiptReviewBatch(
      reconciled.draft,
      {
        operationId: "assistant-cannot-confirm-multi-category",
        expectedRevision: reconciled.draft.revision,
        commands: [{ type: "set_header", field: "multiCategoryConfirmed", value: true }],
      },
      "assistant",
    );
    expect(assistantConfirmAttempt).toEqual({ ok: false, error: "invalid_command" });
  });

  it("restores prior header confidence when undoing a header edit on lowConfidence fixture", () => {
    const initial = receiptReviewFixtures.lowConfidence;
    expect(initial.confidence.shopName).toBe(0.2);
    const updated = applyReceiptReviewBatch(
      initial,
      {
        operationId: "fix-shop",
        expectedRevision: initial.revision,
        commands: [{ type: "set_header", field: "shopName", value: "修正後ストア" }],
      },
      "assistant",
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.draft.confidence.shopName).toBe(1);

    const undone = undoReceiptReviewChange(updated.draft, updated.changes, updated.draft.revision);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.draft.shopName).toBe(initial.shopName);
    expect(undone.draft.confidence.shopName).toBe(0.2);
    expect(undone.validation.reviewReasons).toContain("low_confidence");
  });
});
