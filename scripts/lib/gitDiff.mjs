import { execFileSync } from "node:child_process";
import { validateCommitSha } from "./gitRevisions.mjs";

/** Read changed paths between two validated commits using NUL-delimited git output. */
export function readChangedFiles({ baseSha, headSha, cwd = process.cwd() }) {
  validateCommitSha(baseSha, "base SHA");
  validateCommitSha(headSha, "head SHA");

  const output = execFileSync(
    "git",
    [
      "--no-pager",
      "diff",
      "--name-only",
      "--no-renames",
      "--diff-filter=ACDMRTUXB",
      "-z",
      `${baseSha}...${headSha}`,
    ],
    {
      cwd,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    },
  );

  return output.split("\0").filter(Boolean);
}
