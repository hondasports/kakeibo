import { ConvexError, type Value } from "convex/values";

const REQUEST_LINE = "[Request ID: 0123456789abcdef] Server Error";
const SERVER_STACK = "    at handler (../../lib/convex/example.ts:1:1)";

/**
 * サーバーが ConvexError を投げたとき、Convex クライアントが実際に投げるエラーを作る。
 * message は関数名・Request ID・スタックを含み、サーバーの文言は data にだけそのまま入る
 * （convex パッケージの browser/logging の createHybridErrorStacktrace と forwardData）。
 */
export function createConvexClientError<T extends Value>(data: T): ConvexError<T> {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  const error = new ConvexError(
    `[CONVEX M(example:run)] ${REQUEST_LINE}\nUncaught ConvexError: ${text}\n${SERVER_STACK}\n  Called by client`,
  );
  return Object.assign(error, { data }) as unknown as ConvexError<T>;
}

/** サーバーが ConvexError 以外で失敗したとき、Convex クライアントが実際に投げるエラーを作る。 */
export function createConvexClientServerError(serverMessage: string): Error {
  return new Error(
    `[CONVEX M(example:run)] ${REQUEST_LINE}\nUncaught Error: ${serverMessage}\n${SERVER_STACK}\n  Called by client`,
  );
}
