#!/usr/bin/env node
/**
 * 委譲先（別のAgent）を起動し、skills/agent-handoff の handoff ディレクトリに状態を残す。
 * 実行環境ごとの起動コマンドは docs/agent-runtimes.md。
 *
 * 使い方:
 *   node scripts/run-worker.mjs --dir <handoffディレクトリの絶対path> -- <起動コマンド> [引数...]
 *
 * - 完了済みの報告が残る場合や前の委譲先が稼働中の場合は、記録を変更せず起動を拒否する。
 * - stdinを閉じて起動する（追加入力を待って止まらないように）。
 * - 標準出力・標準エラーをそのまま表示し、<dir>/log にも追記する。
 * - 子プロセスのPIDを <dir>/pid、終了コードを <dir>/exit に書く。起動時に前回の exit は消す。
 *   scripts/wait-handoff-report.mjs は pid を見て、報告が未完了のまま終わった委譲先を WORKER_EXITED で知らせる。
 * - macOSでは子プロセスが終わるまでスリープを抑止する（caffeinate -i -w <PID>）。蓋を閉じたスリープは防げない。
 * - 子プロセスが終わるまで戻らない。背景実行するか、端末のタブの中で起動する。
 *
 * 終了コード: 子プロセスの終了コード（シグナルで終わったら128+番号、起動できなければ127）。引数エラー・起動拒否は2。
 */

import { spawn } from "node:child_process";
import {
  closeSync,
  constants,
  createWriteStream,
  lstatSync,
  mkdirSync,
  openSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hasFinalLine, isProcessAlive, readPidFile } from "./wait-handoff-report.mjs";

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

// handoffディレクトリは委譲先も書ける。委譲先が置いたシンボリックリンクを親がたどると、
// 委譲先の書込制限の外にあるファイルを親の権限で上書きしてしまうため、リンクはたどらない。
const FRESH_FILE_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
const LOG_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0);

/** Replaces whatever is at `file` (including a symlink) with a new regular file. */
function writeFresh(file, content) {
  for (let attempt = 0; ; attempt += 1) {
    rmSync(file, { force: true });
    try {
      const fd = openSync(file, FRESH_FILE_FLAGS, 0o644);
      try {
        // writeFileSync は全バイトを書き終えるまで書く（writeSync の部分書込を成功扱いしない）
        writeFileSync(fd, content);
      } finally {
        closeSync(fd);
      }
      return;
    } catch (error) {
      // 消した直後に委譲先が作り直した場合だけ、やり直す
      if (error?.code !== "EEXIST" || attempt >= 2) throw error;
    }
  }
}

function openLogStream(file) {
  try {
    if (lstatSync(file).isSymbolicLink()) rmSync(file);
  } catch {
    // 無ければ新しく作る
  }
  return createWriteStream(file, { fd: openSync(file, LOG_FLAGS, 0o644) });
}

/** Identifies the handoff directory itself; a symlink put in its place does not match. */
function directoryIdentity(dir) {
  try {
    const stat = lstatSync(dir);
    return stat.isDirectory() ? `${stat.dev}:${stat.ino}` : null;
  } catch {
    return null;
  }
}

function readRegular(file) {
  try {
    return lstatSync(file).isFile() ? readFileSync(file, "utf8") : null;
  } catch {
    return null;
  }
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

export function runWorker(
  { dir, command, args },
  { keepAwake = caffeinate, createLog = openLogStream } = {},
) {
  mkdirSync(dir, { recursive: true });
  const identity = directoryIdentity(dir);
  if (identity === null)
    throw new Error(`--dir がディレクトリではない（リンクは使わない）: ${dir}`);
  const report = path.join(dir, "report.md");
  if (hasFinalLine(readRegular(report))) {
    throw new Error(
      "前回の委譲先の終了を確認し、report.md を report-round<N>.md に退避してください",
    );
  }
  const pid = readPidFile(report);
  if (pid !== null && readRegular(path.join(dir, "exit")) === null && isProcessAlive(pid)) {
    throw new Error(`前回の委譲先が稼働中です（pid=${pid}）。終了を待ってください`);
  }

  const warn = (message) => process.stderr.write(`run-worker: ${message}\n`);
  // 記録の直前に、handoffディレクトリが起動時と同じものかを確かめる（委譲先がリンクへ差し替えた場所に書かない）。
  // 確かめてから書くまでの間の差し替えは、Nodeのfsでは防ぎきれない。
  const record = (name, content) => {
    if (directoryIdentity(dir) !== identity) {
      warn(`handoffディレクトリが差し替えられたため ${name} を書かない: ${dir}`);
      return false;
    }
    writeFresh(path.join(dir, name), content);
    return true;
  };
  rmSync(path.join(dir, "exit"), { force: true });
  rmSync(path.join(dir, "pid"), { force: true });
  rmSync(path.join(dir, "log-error"), { force: true });
  const log = createLog(path.join(dir, "log"));
  let logError = null;
  log.on("error", (error) => {
    if (logError) return;
    logError = error;
    warn(`log に書けなくなった（以降のlogは不完全）: ${error.message}`);
  });
  const writeLog = (chunk) => {
    if (!logError) log.write(chunk);
  };

  return new Promise((resolve) => {
    let childPid;
    const finish = (code) => {
      try {
        // 後から起動した別の run-worker が pid を書き換えていたら、その起動の exit を上書きしない
        const recorded = readRegular(path.join(dir, "pid"))?.trim();
        if (childPid !== undefined && recorded !== String(childPid)) {
          warn(`pid が別の起動に替わっているため exit を書かない（終了コード ${code}）`);
        } else {
          record("exit", `${code}\n`);
        }
        if (logError) record("log-error", `${logError.message}\n`);
      } catch (error) {
        warn(`exit を書けなかった: ${error.message}`);
      }
      if (logError) resolve(code);
      else log.end(() => resolve(code));
    };

    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    child.on("error", (error) => {
      const message = `run-worker: 起動できなかった: ${error.message}\n`;
      writeLog(message);
      process.stderr.write(message);
      finish(127);
    });
    if (child.pid === undefined) return;
    childPid = child.pid;

    let pidRecorded = false;
    try {
      pidRecorded = record("pid", `${child.pid}\n`);
    } catch (error) {
      warn(`pid を書けなかった: ${error.message}`);
    }
    if (!pidRecorded) {
      // 待機側が終了を検知できない委譲先を走らせ続けない
      warn("pid を記録できなかったため委譲先を止める");
      child.kill("SIGTERM");
    } else {
      process.stderr.write(`RUN_WORKER pid=${child.pid}\n`);
      keepAwake(child.pid);
    }

    const forward = (signal) => child.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);

    for (const [stream, out] of [
      [child.stdout, process.stdout],
      [child.stderr, process.stderr],
    ]) {
      stream.on("data", (chunk) => {
        out.write(chunk);
        writeLog(chunk);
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
