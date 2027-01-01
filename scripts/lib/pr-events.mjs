import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const events = [
  "review.submitted",
  "comment.created",
  "state.changed",
  "head.changed",
  "merge_conflict",
  "check_suite.status.changed",
].map((name) => `com.github.pull_request.${name}.v1`);

export function listenForPrEvents(url, logError, { spawnListener = spawn, signals = process }) {
  let stopped = false;
  let pending = false;
  let wake;
  let child;

  function notify() {
    // 判定中の通知も次の待機に引き渡す。複数届いても最新状態の取得は1回でよい。
    pending = true;
    wake?.();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    signals.off("SIGINT", interrupt);
    signals.off("SIGTERM", terminate);
    if (child && child.exitCode == null && child.signalCode == null) child.kill("SIGKILL");
    wake?.();
  }

  function interrupt() {
    stop();
    signals.exit(130);
  }

  function terminate() {
    stop();
    signals.exit(143);
  }

  function fallback(reason) {
    if (stopped) return;
    stop();
    logError(`gh event listen: ${reason}。間隔をあけた確認に切り替えます`);
  }

  try {
    child = spawnListener(
      "gh",
      ["event", "listen", "--resource", url, "--event", events.join(","), "--follow"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    fallback(error.code ?? "起動失敗");
    return null;
  }

  signals.once("SIGINT", interrupt);
  signals.once("SIGTERM", terminate);
  child.on("error", (error) => fallback(error.code ?? "起動失敗"));
  child.once("close", (code, signal) => {
    child = null;
    fallback(`終了 (${signal ?? code})`);
  });
  function readLines(input, onLine) {
    createInterface({ input })
      .on("error", (error) => fallback(error.code ?? "読み取り失敗"))
      .on("line", onLine);
  }
  readLines(child.stdout, notify);
  readLines(child.stderr, (line) => {
    const status = line.trim();
    if (
      status === "Listening for events." ||
      status === "Listening for events on a new subscription."
    ) {
      notify();
    }
  });

  return {
    stop,
    async wait(ms) {
      if (!pending && !stopped) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, ms);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        wake = undefined;
      }
      pending = false;
      return !stopped;
    },
  };
}
