import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function collectTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const filePath = path.join(directory, entry);
    if (statSync(filePath).isDirectory()) return collectTypeScriptFiles(filePath);
    return filePath.endsWith(".ts") ? [filePath] : [];
  });
}

describe("Convex module boundary", () => {
  it("deploy対象のConvex moduleはtest-onlyのconvex-test/test.setupをimportしない", () => {
    const convexRoot = path.resolve("convex");
    const offenders = collectTypeScriptFiles(convexRoot)
      .filter((filePath) => !filePath.endsWith(".test.ts") && !filePath.endsWith("test.setup.ts"))
      .filter((filePath) => {
        const source = readFileSync(filePath, "utf8");
        return (
          /from\s+["'](?:convex-test|[^"']*test\.setup)["']/.test(source) ||
          /import\s+["'][^"']*test\.setup["']/.test(source)
        );
      })
      .map((filePath) => path.relative(process.cwd(), filePath));

    expect(offenders).toEqual([]);
  });
});
