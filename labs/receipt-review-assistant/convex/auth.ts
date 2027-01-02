import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export type LabDbCtx = QueryCtx | MutationCtx;

const CAPABILITY_TTL_MS = 24 * 60 * 60 * 1000;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function assertLabRuntimeEnabled(): void {
  if (process.env.RECEIPT_ASSISTANT_LAB_ENABLED !== "true") {
    throw new ConvexError("Receipt review lab is disabled");
  }

  const value = process.env.CONVEX_CLOUD_URL;
  if (!value) throw new ConvexError("Receipt review lab requires its local Convex deployment");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConvexError("Receipt review lab requires its local Convex deployment");
  }
  if (
    url.protocol !== "http:" ||
    !LOOPBACK_HOSTS.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new ConvexError("Receipt review lab is available only on a loopback Convex deployment");
  }
}

function createCapability(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashCapability(capability: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(capability));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createCapabilityRecord(ctx: MutationCtx) {
  assertLabRuntimeEnabled();
  const capability = createCapability();
  const now = Date.now();
  const groupId = await ctx.db.insert("labReviewGroups", {
    label: "Synthetic household",
    createdAt: now,
  });
  const userId = `lab-user-${crypto.randomUUID()}`;
  const memberId = await ctx.db.insert("labReviewMembers", {
    userId,
    groupId,
    capabilityHash: await hashCapability(capability),
    expiresAt: now + CAPABILITY_TTL_MS,
    createdAt: now,
  });
  return { capability, expiresAt: now + CAPABILITY_TTL_MS, memberId };
}

export async function requireLabMember(ctx: LabDbCtx, capability: string) {
  assertLabRuntimeEnabled();
  if (capability.length !== 64 || !/^[a-f0-9]{64}$/.test(capability)) {
    throw new ConvexError("Invalid lab capability");
  }
  const capabilityHash = await hashCapability(capability);
  const member = await ctx.db
    .query("labReviewMembers")
    .withIndex("by_capability_hash", (q) => q.eq("capabilityHash", capabilityHash))
    .unique();
  if (!member || member.expiresAt <= Date.now())
    throw new ConvexError("Lab capability is expired or invalid");
  const group = await ctx.db.get(member.groupId);
  if (!group) throw new ConvexError("Synthetic lab group is unavailable");
  return { member, group };
}

export async function requireSessionAccess(
  ctx: LabDbCtx,
  capability: string,
  sessionId: Id<"labReviewSessions">,
) {
  const { member, group } = await requireLabMember(ctx, capability);
  const session = await ctx.db.get(sessionId);
  if (!session || session.ownerId !== member.userId || session.groupId !== group._id) {
    throw new ConvexError("Lab session not found");
  }
  return { member, group, session };
}
