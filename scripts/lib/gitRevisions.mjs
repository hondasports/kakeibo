export const COMMIT_SHA_PATTERN = /^[0-9a-f]{40}$/i;

/** Reject untrusted git revision input before passing it to the git subprocess. */
export function validateCommitSha(value, name) {
  if (!COMMIT_SHA_PATTERN.test(value)) {
    throw new Error(`${name} must be a 40-character hexadecimal commit SHA`);
  }
}
