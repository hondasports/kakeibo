import type { UserIdentity } from "convex/server";

export function createTestIdentity(): UserIdentity {
  return {
    tokenIdentifier: "https://issuer.example|user-001",
    subject: "user-001",
    issuer: "https://issuer.example",
  };
}
