#!/usr/bin/env node
/**
 * 委譲先の報告ファイル（skills/agent-handoff の report.md）が指定roundで完了するまで待つ。
 * Agentはこれを背景実行し、終了通知で再開する（待ち方を都度書き起こさない）。
 *
 * 使い方:
 *   node scripts/wait-handoff-report.mjs --report <report.mdの絶対path> --round <N>
 *     [--surface <cmux surface>] [--timeout-minutes <分>] [--interval-seconds <秒>]
 *
 * 終了コード: 0 REPORT_READY / 2 WAITING_APPROVAL（Devin CLIの許可待ち）/ 1 TIMEOUT・引数エラー
 * timeoutの既定は、許可待ちを画面で判定できる --surface ありで360分、なしで30分。
 * 画面を読めなくなったら SCREEN_UNAVAILABLE を出し、--surface なしと同じ30分の期限に切り替える。
 */

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FINAL_LINE = /^(?:STATUS: (?:DONE|BLOCKED)|VERDICT: (?:CLEAN|NEEDS_FIX))$/;
const APPROVAL_PROMPT = "❭ Allow";

/** The report is complete when its first line names the round and its last line is final. */
export function isReportReady(text, round) {
  const lines = String(text).replaceAll("\r", "").split("\n");
  const nonEmpty = lines.filter((line) => line.trim() !== "");
  return lines[0] === `round: ${round}` && FINAL_LINE.test(nonEmpty.at(-1) ?? "");
}

export function isWaitingApproval(screen) {
  return String(screen).includes(APPROVAL_PROMPT);
}

export function parseArguments(argv) {
  const options = {
    report: "",
    round: null,
    surface: "",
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
    else if (arg === "--timeout-minutes") options.timeoutMinutes = Number(value());
    else if (arg === "--interval-seconds") options.intervalSeconds = Number(value());
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!path.isAbsolute(options.report)) throw new Error("--report には絶対pathを指定してください");
  if (!Number.isInteger(options.round) || options.round < 0) {
    throw new Error("--round には0以上の整数を指定してください");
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

function readScreen(surface) {
  const result = spawnSync("cmux", ["read-screen", "--surface", surface, "--lines", "15"], {
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout : null;
}

export async function waitForReport(
  { report, round, surface, timeoutMinutes, intervalSeconds },
  {
    now = Date.now,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    screen = readScreen,
  } = {},
) {
  let deadline = now() + timeoutMinutes * 60_000;
  let watchedSurface = surface;
  for (;;) {
    if (existsSync(report)) {
      const text = readFileSync(report, "utf8");
      if (isReportReady(text, round)) {
        console.log("REPORT_READY");
        console.log(text.split("\n").slice(-40).join("\n"));
        return 0;
      }
    }
    if (watchedSurface) {
      const text = screen(watchedSurface);
      if (text === null) {
        // 許可待ちを判定できないまま6時間待たない
        console.log("SCREEN_UNAVAILABLE: 許可待ちを判定できないため、期限を30分に切り替える");
        watchedSurface = "";
        deadline = Math.min(deadline, now() + 30 * 60_000);
      } else if (isWaitingApproval(text)) {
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
