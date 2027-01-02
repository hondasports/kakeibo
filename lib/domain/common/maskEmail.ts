/** 文字列の全体が1つのメールアドレス。@ より前が日本語などのアドレスを拾うために使う。 */
const WHOLE_ADDRESS = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
/**
 * 文中のメールアドレス。文字の範囲を ASCII に限る。
 * 日本語の文では前後に空白が無く、広く取ると「誤ってtaro@example.comへ」の前後まで伏せてしまうため。
 */
const ADDRESS_IN_TEXT = /[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

const ALREADY_MASKED = /^[^*]?\*{3}@/;

/** `taro@example.com` → `t***@example.com`。 */
function maskAddress(address: string): string {
  if (ALREADY_MASKED.test(address)) return address;
  const [first = ""] = address;
  return `${first}***${address.slice(address.lastIndexOf("@"))}`;
}

/**
 * 文字列に含まれるメールアドレスを、@ より前の先頭1文字だけ残して伏せる。
 * 伏せた文字列をもう一度渡しても変わらない。
 */
export function maskEmailAddresses(text: string): string {
  // 文中のアドレスを先に探す。全体を先に見ると「誤ってtaro@example.com」を文ごと伏せてしまう。
  if (text.search(ADDRESS_IN_TEXT) >= 0) return text.replace(ADDRESS_IN_TEXT, maskAddress);
  return WHOLE_ADDRESS.test(text) ? maskAddress(text) : text;
}
