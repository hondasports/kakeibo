import { reverificationError } from "@clerk/backend/internal";
import { v } from "convex/values";

/** Clerk strict reverificationが必要なときにクライアントへ返す共通形状。 */
export const strictReverificationHintValidator = v.object({
  clerk_error: v.object({
    type: v.literal("forbidden"),
    reason: v.literal("reverification-error"),
    metadata: v.object({ reverification: v.literal("strict") }),
  }),
});

export type StrictReverificationHint = {
  clerk_error: {
    type: "forbidden";
    reason: "reverification-error";
    metadata: { reverification: "strict" };
  };
};

export function createStrictReverificationHint(): StrictReverificationHint {
  return reverificationError("strict") as StrictReverificationHint;
}
