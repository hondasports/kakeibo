#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const labRoot = resolve(repoRoot, "labs/receipt-review-assistant");
const requireLab = createRequire(resolve(labRoot, "package.json"));
const convexBin = resolve(dirname(requireLab.resolve("convex/package.json")), "bin/main.js");
const viteBin = resolve(repoRoot, "node_modules/vite/bin/vite.js");

const parsePort = (name, fallback) => {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} には1〜65535の整数ポートを指定してください`);
  }
  return value;
};

const ports = {
  api: parsePort("LAB_CONVEX_API_PORT", 3220),
  site: parsePort("LAB_CONVEX_SITE_PORT", 3221),
  vite: parsePort("LAB_VITE_PORT", 5180),
};
if (new Set(Object.values(ports)).size !== 3) {
  throw new Error("LabのVite/API/HTTP actionsには異なるポートを指定してください");
}
if (Object.values(ports).some((port) => port === 3210 || port === 3211)) {
  throw new Error("3210/3211は通常のlocal Convex用です。Lab専用の別ポートを指定してください");
}

async function ensurePortAvailable(port) {
  await new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once("error", () => reject(new Error(`Lab port ${port} is already in use`)));
    server.listen(port, "127.0.0.1", () =>
      server.close((error) => (error ? reject(error) : resolvePromise())),
    );
  });
}

function isolatedEnvironment(extra = {}) {
  const env = {};
  for (const name of ["PATH", "HOME", "USER", "TMPDIR", "TEMP", "TMP", "LANG", "TERM"]) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  return { ...env, ...extra };
}

function start(command, args, cwd, env, { capture = false } = {}) {
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (capture) {
    child.logBuffer = "";
    const collect = (chunk) => {
      child.logBuffer = `${child.logBuffer}${chunk}`.slice(-128 * 1024);
      process.stdout.write(chunk);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
  }
  return child;
}

function runConvex(args, env, deploymentEnv, { capture = false } = {}) {
  const result = spawnSync(process.execPath, [convexBin, ...args, "--env-file", deploymentEnv], {
    cwd: labRoot,
    env,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    timeout: 30_000,
  });
  if (result.status !== 0) {
    const detail = capture ? `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim() : "";
    throw new Error(`Lab Convex command failed${detail ? `: ${detail}` : ""}`);
  }
  return capture ? String(result.stdout ?? "").trim() : "";
}

function applyLabEnvironment(env, deploymentEnv, { liveOpenAi, labOpenAiKey }) {
  runConvex(["env", "set", "RECEIPT_ASSISTANT_LAB_ENABLED", "true"], env, deploymentEnv);
  if (liveOpenAi) {
    runConvex(["env", "set", "RECEIPT_ASSISTANT_LAB_MODEL", "openai"], env, deploymentEnv);
    runConvex(
      ["env", "set", "RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY", labOpenAiKey],
      env,
      deploymentEnv,
      { capture: true },
    );
    return;
  }
  runConvex(["env", "set", "RECEIPT_ASSISTANT_LAB_MODEL", "stub"], env, deploymentEnv);
  // Clear any previously set live key so default stub mode never retains credentials.
  spawnSync(
    process.execPath,
    [
      convexBin,
      "env",
      "remove",
      "RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY",
      "--env-file",
      deploymentEnv,
    ],
    {
      cwd: labRoot,
      env,
      stdio: "ignore",
      timeout: 30_000,
    },
  );
}

function stop(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  try {
    child.kill("SIGINT");
  } catch {
    // The process may have exited between the status check and signal.
  }
}

async function waitForApi(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Convex local process exited (${child.exitCode})`);
    try {
      const response = await fetch(`${url}/version`, { signal: AbortSignal.timeout(800) });
      if (response.ok) return;
    } catch {
      // The local backend is still starting.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
  }
  throw new Error("Lab専用Convex local backendが60秒以内に起動しませんでした");
}

async function waitForFunctionsReady(child, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let failureSeenAt = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error(`Convex functions did not deploy (exit ${child.exitCode})`);
    if (child.logBuffer.includes("Convex functions ready")) return;
    if (/Schema validation failed|✘ \[ERROR\]/.test(child.logBuffer)) {
      failureSeenAt ??= Date.now();
      if (Date.now() - failureSeenAt >= 1_500) {
        const diagnostic = child.logBuffer
          .split(/\r?\n/)
          .find((line) => /Schema validation failed|✘ \[ERROR\]/.test(line));
        throw new Error(`Lab Convex deploy failed: ${diagnostic ?? "build error"}`);
      }
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
  }
  const diagnostic = child.logBuffer
    .split(/\r?\n/)
    .filter((line) => /error|failed|could not|✘/i.test(line))
    .slice(-8)
    .map((line) =>
      line
        .replace(/((?:api[_-]?key|secret|token|password)\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]")
        .replace(/\b(?:sk|pk)-[a-z0-9_-]{12,}\b/gi, "[REDACTED]"),
    )
    .join("\n");
  throw new Error(
    `Lab Convex functions were not ready within 120 seconds${diagnostic ? `:\n${diagnostic}` : "; no build error lines were captured"}`,
  );
}

async function stopAndWait(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolvePromise) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(forceTimer);
      resolvePromise();
    };
    const forceTimer = setTimeout(() => {
      child.kill("SIGTERM");
      setTimeout(() => {
        child.kill("SIGKILL");
        setTimeout(finish, 250);
      }, 500);
    }, 3_000);
    child.once("exit", finish);
    stop(child);
  });
}

function parseConvexJson(output) {
  const jsonStart = output.indexOf("{");
  const jsonEnd = output.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < jsonStart)
    throw new Error("Lab Convex returned an unexpected result");
  return JSON.parse(output.slice(jsonStart, jsonEnd + 1));
}

async function main() {
  const probeOnly = process.argv.includes("--probe");
  const verifyPersistence = process.argv.includes("--verify-persistence");
  const liveOpenAi = process.argv.includes("--live-openai");
  const labOpenAiKey = liveOpenAi
    ? (process.env.RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY ?? "").trim()
    : "";
  if (liveOpenAi && !labOpenAiKey) {
    throw new Error(
      "--live-openai には専用の RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY が必要です（通常の OPENAI_API_KEY や .env.local は参照しません）",
    );
  }
  const labEnvOptions = { liveOpenAi, labOpenAiKey };
  const apiUrl = `http://127.0.0.1:${ports.api}`;
  const siteUrl = `http://127.0.0.1:${ports.site}`;
  const deploymentEnv = resolve(labRoot, ".lab-deployment.env");
  const { writeFileSync, unlinkSync } = await import("node:fs");
  writeFileSync(deploymentEnv, "CONVEX_DEPLOYMENT=anonymous:anonymous-agent\n", { mode: 0o600 });

  let convex;
  let vite;
  let stopping = false;
  const cleanup = async (exitCode = 0) => {
    if (stopping) return;
    stopping = true;
    await Promise.all([stopAndWait(vite), stopAndWait(convex)]);
    try {
      unlinkSync(deploymentEnv);
    } catch {
      // The temporary deployment selector may already have been removed.
    }
    process.exitCode = exitCode;
  };

  process.once("SIGINT", () => void cleanup(130));
  process.once("SIGTERM", () => void cleanup(143));

  try {
    for (const port of Object.values(ports)) await ensurePortAvailable(port);
    const convexEnv = isolatedEnvironment({
      CONVEX_AGENT_MODE: "anonymous",
      CONVEX_ALLOW_ANONYMOUS: "true",
    });
    convex = start(
      process.execPath,
      [
        convexBin,
        "dev",
        "--env-file",
        deploymentEnv,
        "--local-cloud-port",
        String(ports.api),
        "--local-site-port",
        String(ports.site),
      ],
      labRoot,
      convexEnv,
      { capture: true },
    );
    await waitForApi(apiUrl, convex);
    applyLabEnvironment(convexEnv, deploymentEnv, labEnvOptions);
    await waitForFunctionsReady(convex);
    console.log(`[receipt-review-lab] anonymous Convex functions deployed at ${apiUrl}`);

    if (verifyPersistence) {
      const touched = parseConvexJson(
        runConvex(["run", "runtimeProbe:touch", "{}"], convexEnv, deploymentEnv, { capture: true }),
      );
      if (touched?.marker !== "receipt-review-lab-runtime-v1") {
        throw new Error("Lab runtime did not persist its synthetic marker");
      }

      await stopAndWait(convex);
      convex = start(
        process.execPath,
        [
          convexBin,
          "dev",
          "--env-file",
          deploymentEnv,
          "--local-cloud-port",
          String(ports.api),
          "--local-site-port",
          String(ports.site),
        ],
        labRoot,
        convexEnv,
        { capture: true },
      );
      await waitForApi(apiUrl, convex);
      applyLabEnvironment(convexEnv, deploymentEnv);
      await waitForFunctionsReady(convex);
      const loaded = parseConvexJson(
        runConvex(["run", "runtimeProbe:read", "{}"], convexEnv, deploymentEnv, { capture: true }),
      );
      if (loaded?.marker !== "receipt-review-lab-runtime-v1") {
        throw new Error("Synthetic runtime marker did not survive the local backend restart");
      }
      console.log("[receipt-review-lab] synthetic runtime marker survived a local backend restart");
      await cleanup(0);
      return;
    }

    if (probeOnly) {
      await cleanup(0);
      return;
    }

    const viteMode = liveOpenAi ? "openai" : "stub";
    const viteEnv = isolatedEnvironment({
      VITE_CONVEX_URL: apiUrl,
      VITE_CONVEX_SITE_URL: siteUrl,
      VITE_RECEIPT_ASSISTANT_LAB_ENABLED: "true",
      VITE_RECEIPT_REVIEW_LAB_MODE: viteMode,
    });
    vite = start(
      process.execPath,
      [viteBin, labRoot, "--host", "127.0.0.1", "--port", String(ports.vite), "--strictPort"],
      repoRoot,
      viteEnv,
    );
    console.log(
      `[receipt-review-lab] ${liveOpenAi ? "openai live mode (dedicated key)" : "stub mode"} at http://127.0.0.1:${ports.vite}`,
    );

    const childExit = (name, child) =>
      new Promise((resolvePromise) => {
        child.once("exit", (code, signal) => {
          if (!stopping) {
            console.error(
              `[receipt-review-lab] ${name} exited${signal ? ` (${signal})` : ` (${code})`}`,
            );
            void cleanup(code ?? 1);
          }
          resolvePromise();
        });
        child.once("error", (error) => {
          if (!stopping) {
            console.error(`[receipt-review-lab] ${name} failed: ${error.message}`);
            void cleanup(1);
          }
          resolvePromise();
        });
      });
    await Promise.race([childExit("Convex", convex), childExit("Vite", vite)]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    await cleanup(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
