import { describe, expect, it } from "vitest";
import { verifySessionTokenReverification } from "./sessionTokenReverification";
import type { SessionTokenVerifier } from "./sessionTokenVerifier";

const NOW_IN_SECONDS = 1_800_000_000;
const identity = { issuer: "https://issuer.example", subject: "clerk-user" };

function verifierReturning(
  verification: Awaited<ReturnType<SessionTokenVerifier["verify"]>> | Error,
): SessionTokenVerifier {
  return {
    async verify() {
      if (verification instanceof Error) throw verification;
      return verification;
    },
  };
}

function verifiedClaims(overrides: Record<string, unknown> = {}) {
  return {
    kind: "verified" as const,
    claims: {
      iss: identity.issuer,
      sub: identity.subject,
      sid: "session-id",
      iat: NOW_IN_SECONDS,
      fva: [0, -1],
      ...overrides,
    },
  };
}

async function evaluateWith(verifier: SessionTokenVerifier) {
  return await verifySessionTokenReverification({
    verifier,
    sessionToken: "session-token",
    identity,
    requirement: "strict",
    nowInSeconds: NOW_IN_SECONDS,
  });
}

describe("verifySessionTokenReverification", () => {
  it("strict を満たす検証済みsession tokenならsatisfiedを返す", async () => {
    await expect(evaluateWith(verifierReturning(verifiedClaims()))).resolves.toBe("satisfied");
  });

  it("有効だがstrictを満たさないtokenならreverification_requiredを返す", async () => {
    await expect(evaluateWith(verifierReturning(verifiedClaims({ fva: [10, -1] })))).resolves.toBe(
      "reverification_required",
    );
  });

  it.each([
    ["verification invalid", verifierReturning({ kind: "invalid" })],
    ["verification throws", verifierReturning(new Error("verify failed"))],
    ["sid missing", verifierReturning(verifiedClaims({ sid: undefined }))],
    ["sid empty", verifierReturning(verifiedClaims({ sid: "" }))],
    ["issuer mismatch", verifierReturning(verifiedClaims({ iss: "https://other.example" }))],
    ["subject mismatch", verifierReturning(verifiedClaims({ sub: "clerk-other" }))],
    ["fva malformed", verifierReturning(verifiedClaims({ fva: "bad" }))],
    ["iat missing", verifierReturning(verifiedClaims({ iat: undefined }))],
  ])("%s は invalid を返す", async (_label, verifier) => {
    await expect(evaluateWith(verifier as SessionTokenVerifier)).resolves.toBe("invalid");
  });
});
