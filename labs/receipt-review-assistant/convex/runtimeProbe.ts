import { mutation, query } from "./_generated/server";
import { assertLabRuntimeEnabled } from "./auth";

const PROBE_KEY = "receipt-review-lab-runtime-v1";

export const touch = mutation({
  args: {},
  handler: async (ctx) => {
    assertLabRuntimeEnabled();
    const existing = await ctx.db
      .query("labRuntimeMarkers")
      .withIndex("by_key", (q) => q.eq("key", PROBE_KEY))
      .unique();
    if (existing) return { marker: existing.key, createdAt: existing.createdAt };
    const createdAt = Date.now();
    await ctx.db.insert("labRuntimeMarkers", { key: PROBE_KEY, createdAt });
    return { marker: PROBE_KEY, createdAt };
  },
});

export const read = query({
  args: {},
  handler: async (ctx) => {
    assertLabRuntimeEnabled();
    const marker = await ctx.db
      .query("labRuntimeMarkers")
      .withIndex("by_key", (q) => q.eq("key", PROBE_KEY))
      .unique();
    return marker ? { marker: marker.key, createdAt: marker.createdAt } : null;
  },
});
