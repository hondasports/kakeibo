import {
  evaluateReverification,
  type ReverificationEvaluation,
  type ReverificationRequirement,
} from "./reverification";
import type { SessionTokenVerifier } from "./sessionTokenVerifier";

export type SessionTokenIdentity = {
  issuer: string;
  subject: string;
};

type VerifySessionTokenReverificationInput = {
  verifier: SessionTokenVerifier;
  sessionToken: string;
  identity: SessionTokenIdentity;
  requirement: ReverificationRequirement;
  nowInSeconds: number;
};

/**
 * Clerk session token の検証、主体照合、sid確認、再認証レベル判定を行う。
 * 詳細理由は返さず、利用側が秘密情報を含むtokenやclaimをclientへ返さないようにする。
 */
export async function verifySessionTokenReverification({
  verifier,
  sessionToken,
  identity,
  requirement,
  nowInSeconds,
}: VerifySessionTokenReverificationInput): Promise<ReverificationEvaluation> {
  let verification;
  try {
    verification = await verifier.verify(sessionToken);
  } catch {
    return "invalid";
  }
  if (verification.kind !== "verified") return "invalid";
  if (
    typeof verification.claims.sid !== "string" ||
    verification.claims.sid.length === 0 ||
    verification.claims.iss !== identity.issuer ||
    verification.claims.sub !== identity.subject
  ) {
    return "invalid";
  }
  return evaluateReverification({
    requirement,
    fva: verification.claims.fva,
    iat: verification.claims.iat,
    nowInSeconds,
  });
}
