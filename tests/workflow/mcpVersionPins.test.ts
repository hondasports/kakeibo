import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const readText = (path: string) => readFileSync(path, "utf8");

// package.json に含まれ、MCP設定で npx 起動される依存。lockfile の解決版と MCP設定の版を揃える。
const packagesStartedByMcp = ["chrome-devtools-mcp", "convex"] as const;

const resolvedVersionInLockfile = (lockfile: string, packageName: string) => {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^  ${escaped}@([0-9][^:(\\s]*):$`, "m").exec(lockfile);
  if (!match) {
    throw new Error(`pnpm-lock.yaml に ${packageName} の解決版が無い`);
  }
  return match[1];
};

const pinnedVersionInMcpConfig = (configPath: string, packageName: string) => {
  const config = JSON.parse(readText(configPath)) as {
    mcpServers: Record<string, { args?: string[] }>;
  };
  const versions = Object.values(config.mcpServers)
    .flatMap((server) => server.args ?? [])
    .filter((arg) => arg.startsWith(`${packageName}@`))
    .map((arg) => arg.slice(packageName.length + 1));
  return versions;
};

const mcpConfigPaths = ["mcp.json", ".devin/mcp_config.json"] as const;

describe("MCP起動パッケージの版", () => {
  const lockfile = readText("pnpm-lock.yaml");

  for (const packageName of packagesStartedByMcp) {
    test(`${packageName} の MCP設定の版は pnpm-lock.yaml の解決版と一致する`, () => {
      const locked = resolvedVersionInLockfile(lockfile, packageName);

      for (const configPath of mcpConfigPaths) {
        expect(
          pinnedVersionInMcpConfig(configPath, packageName),
          `${configPath} の ${packageName}`,
        ).toEqual([locked]);
      }
    });
  }
});
