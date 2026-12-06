import { evaluateReverification, type ReverificationEvaluation } from "../auth/reverification";

export const ACCOUNT_DELETION_REAUTHENTICATION_FAILED_CODE =
  "ACCOUNT_DELETION_REAUTHENTICATION_FAILED";

export type StrictReverificationEvaluation = ReverificationEvaluation;

type StrictReverificationInput = {
  fva: unknown;
  iat: unknown;
  nowInSeconds: number;
};

/** 退会開始のstrict判定。判定ロジックの正本は lib/domain/auth/reverification.ts。 */
export function evaluateStrictReverification(
  input: StrictReverificationInput,
): StrictReverificationEvaluation {
  return evaluateReverification({ requirement: "strict", ...input });
}
