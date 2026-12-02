import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";

/** 失敗したグループ削除の再開操作を管理する。 */
export function useGroupDeletionResume() {
  const resume = useMutation(api.groups.deletion.resumeGroupDeletion);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const retryDeletion = async (jobId: Id<"groupDeletionJobs">) => {
    setRetrying(true);
    setRetryError("");
    try {
      await resume({ jobId });
    } catch {
      setRetryError("再開できませんでした。しばらくしてからもう一度お試しください。");
    } finally {
      setRetrying(false);
    }
  };

  return { retryDeletion, retryError, retrying };
}
