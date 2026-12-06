import { describe, expect, it, vi } from "vitest";
import { runPurgeStage } from "./runPurgeStage";

describe("runPurgeStage", () => {
  it("groupInvitations の削除前に未送信の招待メールジョブを停止する", async () => {
    const calls: string[] = [];
    const deps = {
      purge: {
        takeStageDocuments: vi.fn(async () => [
          { id: "invitation-1", clerkInvitationId: "clerk-invitation-1" },
        ]),
        deleteDocument: vi.fn(async () => {
          calls.push("delete");
        }),
      },
      users: {},
      openEmailJobs: {
        cancelOpen: vi.fn(async () => {
          calls.push("cancel");
          return 1;
        }),
      },
    } as unknown as Parameters<typeof runPurgeStage>[0];

    await runPurgeStage(deps, "groupInvitations", "group-1", { deleted: 0, storageFiles: 0 });

    expect(deps.openEmailJobs.cancelOpen).toHaveBeenCalledWith(
      "clerk-invitation-1",
      expect.any(Number),
    );
    expect(deps.purge.deleteDocument).toHaveBeenCalledWith("invitation-1");
    expect(calls).toEqual(["cancel", "delete"]);
  });
});
