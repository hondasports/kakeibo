#!/usr/bin/env node
/**
 * 委譲先の報告ファイル（skills/agent-handoff の report.md）が指定roundで完了するまで待つ。
 * Agentはこれを背景実行し、終了通知で再開する（待ち方を都度書き起こさない）。
 *
 * 使い方:
 *   node scripts/wait-handoff-report.mjs --report <report.mdの絶対path> --round <N>
 *     [--pid <PID>] [--surface <cmuxのterminal（term_… のid等）> --approval-pattern <許可待ちの文言>]
 *     [--timeout-minutes <分>] [--interval-seconds <秒>]
 *
 * 終了コード: 0 REPORT_READY / 2 WAITING_APPROVAL / 3 WORKER_EXITED / 1 TIMEOUT・引数エラー
 * 委譲先のPIDは --pid、無ければ報告と同じディレクトリの pid ファイル（scripts/run-worker.mjs が書く）から読む。
 * 報告が未完了のままそのプロセスが終わったら WORKER_EXITED を出し、exit・log ファイルがあれば添える。
 * 許可待ちの文言は実行環境ごとに違うので呼び出し側が渡す（docs/agent-runtimes.md）。
 * timeoutの既定は、許可待ちを画面で判定できる --surface と --approval-pattern ありで360分、なしで30分。
 * 画面を読めなくなったら SCREEN_UNAVAILABLE を出し、画面なしと同じ30分の期限に切り替える。
 */

import { existsSync, lstatSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FINAL_LINE = /^(?:STATUS: (?:DONE|BLOCKED)|VERDICT: (?:CLEAN|NEEDS_FIX))$/;
const LOG_TAIL_LINES = 20;

/** The report is complete when its first line names the round and its last line is final. */
export function isReportReady(text, round) {
  const lines = String(text).replaceAll("\r", "").split("\n");
  const nonEmpty = lines.filter((line) => line.trim() !== "");
  return lines[0] === `round: ${round}` && FINAL_LINE.test(nonEmpty.at(-1) ?? "");
}

export function isWaitingApproval(screen, approvalPattern) {
  return Boolean(approvalPattern) && String(screen).includes(approvalPattern);
}

/** kill(pid, 0) succeeds or fails with EPERM while the process exists. */
export function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

/** Reads a regular file the worker may have written; symlinks are not followed. */
function readOptional(file) {
  try {
    return lstatSync(file).isFile() ? readFileSync(file, "utf8") : null;
  } catch {
    return null;
  }
}

function readPidFile(report) {
  const text = readOptional(path.join(path.dirname(report), "pid"));
  if (text === null) return null;
  const pid = Number(text.trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function printWorkerExit(dir, pid, withRecords) {
  console.log("WORKER_EXITED");
  console.log(pid === null ? "pid: なし（起動できなかった）" : `pid: ${pid}`);
  // 別のPIDの記録（前回の起動など）は、今回の終了理由として出さない
  if (!withRecords) return;
  const exitCode = readOptional(path.join(dir, "exit"));
  if (exitCode !== null) console.log(`exit: ${exitCode.trim()}`);
  const log = readOptional(path.join(dir, "log"));
  if (log !== null) console.log(log.trimEnd().split("\n").slice(-LOG_TAIL_LINES).join("\n"));
}

export function parseArguments(argv) {
  const options = {
    report: "",
    round: null,
    surface: "",
    approvalPattern: "",
    pid: null,
    timeoutMinutes: null,
    intervalSeconds: 30,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} には値を指定してください`);
      return next;
    };
    if (arg === "--") continue;
    else if (arg === "--report") options.report = value();
    else if (arg === "--round") options.round = Number(value());
    else if (arg === "--surface") options.surface = value();
    else if (arg === "--approval-pattern") options.approvalPattern = value();
    else if (arg === "--pid") options.pid = Number(value());
    else if (arg === "--timeout-minutes") options.timeoutMinutes = Number(value());
    else if (arg === "--interval-seconds") options.intervalSeconds = Number(value());
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!path.isAbsolute(options.report)) throw new Error("--report には絶対pathを指定してください");
  if (!Number.isInteger(options.round) || options.round < 0) {
    throw new Error("--round には0以上の整数を指定してください");
  }
  if (Boolean(options.surface) !== Boolean(options.approvalPattern)) {
    throw new Error("--surface と --approval-pattern は一緒に指定してください");
  }
  if (options.pid !== null && (!Number.isInteger(options.pid) || options.pid <= 0)) {
    throw new Error("--pid には正の整数を指定してください");
  }
  options.timeoutMinutes ??= options.surface ? 360 : 30;
  if (!Number.isFinite(options.timeoutMinutes) || options.timeoutMinutes <= 0) {
    throw new Error("--timeout-minutes には正の数を指定してください");
  }
  if (!Number.isFinite(options.intervalSeconds) || options.intervalSeconds < 1) {
    throw new Error("--interval-seconds には1以上の数を指定してください");
  }
  return options;
}

export function screenReadArgs(surface) {
  return ["terminal", surface, "screen", "read", "--lines", "15"];
}

function readScreen(surface) {
  const result = spawnSync("cmux", screenReadArgs(surface), {
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout : null;
}

export async function waitForReport(
  { report, round, surface, approvalPattern = "", pid = null, timeoutMinutes, intervalSeconds },
  {
    now = Date.now,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    screen = readScreen,
    isAlive = isProcessAlive,
  } = {},
) {
  let deadline = now() + timeoutMinutes * 60_000;
  let watchedSurface = surface;
  const reportReady = () => {
    if (!existsSync(report)) return false;
    const text = readFileSync(report, "utf8");
    if (!isReportReady(text, round)) return false;
    console.log("REPORT_READY");
    console.log(text.split("\n").slice(-40).join("\n"));
    return true;
  };
  for (;;) {
    if (reportReady()) return 0;
    const dir = path.dirname(report);
    const recordedPid = readPidFile(report);
    const workerPid = pid ?? recordedPid;
    if (workerPid === null && pid === null && readOptional(path.join(dir, "exit")) !== null) {
      // run-worker.mjs は起動時に前回の pid・exit を消すので、pid の無い exit は起動の失敗
      printWorkerExit(dir, null, true);
      return 3;
    }
    if (workerPid !== null && !isAlive(workerPid)) {
      // 報告を書いた直後に終わった場合を取りこぼさないよう、終了を見てから報告をもう一度読む
      if (reportReady()) return 0;
      printWorkerExit(dir, workerPid, recordedPid === workerPid);
      return 3;
    }
    if (watchedSurface) {
      const text = screen(watchedSurface);
      if (text === null) {
        // 許可待ちを判定できないまま6時間待たない
        console.log("SCREEN_UNAVAILABLE: 許可待ちを判定できないため、期限を30分に切り替える");
        watchedSurface = "";
        deadline = Math.min(deadline, now() + 30 * 60_000);
      } else if (isWaitingApproval(text, approvalPattern)) {
        console.log("WAITING_APPROVAL");
        return 2;
      }
    }
    if (now() >= deadline) {
      console.log("TIMEOUT");
      return 1;
    }
    await sleep(intervalSeconds * 1000);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await waitForReport(parseArguments(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
