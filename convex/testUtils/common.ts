import type { UserIdentity } from "convex/server";
import type { MutationCtx } from "../_generated/server";

export const VALID_IMAGE_DATA_URL = "data:image/jpeg;base64," + "A".repeat(100);

export function createIdentity(overrides: Partial<UserIdentity> = {}): UserIdentity {
  return {
    tokenIdentifier: "https://issuer.example|user-001",
    subject: "user-001",
    issuer: "https://issuer.example",
    ...overrides,
  };
}

export function createClerkTestIdentity(userId: string): UserIdentity {
  return createIdentity({
    tokenIdentifier: userId,
    subject: `clerk-${userId}`,
  });
}

export function createClerkTestIdentityWithEmail(userId: string): UserIdentity {
  return {
    ...createClerkTestIdentity(userId),
    email: `${userId}@example.test`,
  };
}

export async function withEnv(
  envVars: Record<string, string | undefined>,
  fn: () => Promise<void>,
): Promise<void> {
  const original: Record<string, string | undefined> = {};
  for (const key of Object.keys(envVars)) {
    original[key] = process.env[key];
    if (envVars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = envVars[key];
    }
  }
  try {
    await fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

export type RegisteredMutation = {
  _handler: (ctx: MutationCtx, args: unknown) => Promise<unknown>;
};

export function invokeRegisteredMutation(
  mutation: unknown,
  ctx: MutationCtx,
  args: unknown,
): Promise<unknown> {
  return (mutation as RegisteredMutation)._handler(ctx, args);
}
