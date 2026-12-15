#!/usr/bin/env node
/**
 * 委譲先（別のAgent）を起動し、skills/agent-handoff の handoff ディレクトリに状態を残す。
 * 実行環境ごとの起動コマンドは docs/agent-runtimes.md。
 *
 * 使い方:
 *   node scripts/run-worker.mjs --dir <handoffディレクトリの絶対path> -- <起動コマンド> [引数...]
 *
 * - stdinを閉じて起動する（追加入力を待って止まらないように）。
 * - 標準出力・標準エラーをそのまま表示し、<dir>/log にも追記する。
 * - 子プロセスのPIDを <dir>/pid、終了コードを <dir>/exit に書く。起動時に前回の exit は消す。
 *   scripts/wait-handoff-report.mjs は pid を見て、報告が未完了のまま終わった委譲先を WORKER_EXITED で知らせる。
 * - macOSでは子プロセスが終わるまでスリープを抑止する（caffeinate -i -w <PID>）。蓋を閉じたスリープは防げない。
 * - 子プロセスが終わるまで戻らない。背景実行するか、端末のタブの中で起動する。
 *
 * 終了コード: 子プロセスの終了コード（シグナルで終わったら128+番号、起動できなければ127）。引数エラーは2。
 */

import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function parseArguments(argv) {
  const separator = argv.indexOf("--");
  const own = separator === -1 ? argv : argv.slice(0, separator);
  const command = separator === -1 ? [] : argv.slice(separator + 1);
  let dir = "";
  for (let i = 0; i < own.length; i += 1) {
    if (own[i] === "--dir") {
      dir = own[++i] ?? "";
    } else {
      throw new Error(`unknown option: ${own[i]}`);
    }
  }
  if (!path.isAbsolute(dir))
    throw new Error("--dir にはhandoffディレクトリの絶対pathを指定してください");
  if (command.length === 0) throw new Error("-- の後に起動コマンドを指定してください");
  return { dir, command: command[0], args: command.slice(1) };
}

/** Keep macOS awake until the worker exits. Missing caffeinate only loses the sleep guard. */
function caffeinate(pid) {
  if (process.platform !== "darwin") return;
  const guard = spawn("caffeinate", ["-i", "-w", String(pid)], { detached: true, stdio: "ignore" });
  guard.on("error", () =>
    console.error("run-worker: caffeinate を起動できなかった（スリープは抑止されない）"),
  );
  guard.unref();
}

export function runWorker({ dir, command, args }, { keepAwake = caffeinate } = {}) {
  mkdirSync(dir, { recursive: true });
  rmSync(path.join(dir, "exit"), { force: true });
  rmSync(path.join(dir, "pid"), { force: true });
  const log = createWriteStream(path.join(dir, "log"), { flags: "a" });

  return new Promise((resolve) => {
    const finish = (code) => {
      writeFileSync(path.join(dir, "exit"), `${code}\n`);
      log.end(() => resolve(code));
    };

    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    child.on("error", (error) => {
      const message = `run-worker: 起動できなかった: ${error.message}\n`;
      log.write(message);
      process.stderr.write(message);
      finish(127);
    });
    if (child.pid === undefined) return;

    writeFileSync(path.join(dir, "pid"), `${child.pid}\n`);
    keepAwake(child.pid);

    const forward = (signal) => child.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);

    for (const [stream, out] of [
      [child.stdout, process.stdout],
      [child.stderr, process.stderr],
    ]) {
      stream.on("data", (chunk) => {
        out.write(chunk);
        log.write(chunk);
      });
    }

    child.on("close", (code, signal) => {
      process.off("SIGINT", forward);
      process.off("SIGTERM", forward);
      finish(code ?? 128 + (os.constants.signals[signal] ?? 0));
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runWorker(parseArguments(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
