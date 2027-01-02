/**
 * 文字列の全体が1つのメールアドレス。招待で受け付ける形（groups/email.ts）と同じく、@ より前の文字を限らない。
 * 名前まで伏せないよう、「佐藤（taro@example.com）」のように @ より後ろにかっこがあるものと、「家計簿@Ver.2」のような数字で始まる末尾は除く。
 */
const WHOLE_ADDRESS =
  /^[^\s@]+@(?:[^\s@.()<>[\]（）＜＞「」【】]+\.)+[^\s@.()<>[\]（）＜＞「」【】\d][^\s@.()<>[\]（）＜＞「」【】]*$/;
/**
 * 文中のアドレスの、@ より前の部分。ASCII の文字だけを拾う。
 * 日本語の文は前後に空白が無く、広く取ると「会社の@example.comの方を招待」のような文まで伏せてしまうため。
 */
const LOCAL_PART_IN_TEXT = /[\w.%+'-]+(?=[@＠][^\s@＠.*]+\.[^\s@＠.*])/g;

const keepFirst = (localPart: string) => `${localPart.slice(0, 1)}***`;

/**
 * 文に含まれるメールアドレスを `t***@example.com` の形に伏せる。既に伏せたものは変わらない。
 * @ より前に ASCII の英数字と . _ % + ' - 以外を含むアドレスは、文との境目が決められないため、伏せられないか一部が残る。
 */
export function maskEmailsInText(text: string): string {
  return text.replace(LOCAL_PART_IN_TEXT, keepFirst);
}

/**
 * 表示名がメールアドレスのときは、@ より前を先頭の1文字だけ残して伏せる。
 * 名前が取れない人は、メールアドレスがそのまま表示名になる（users/displayName.ts）。
 */
export function maskNameOrEmail(name: string): string {
  if (!WHOLE_ADDRESS.test(name)) return maskEmailsInText(name);
  const [first = ""] = name;
  return `${first}***${name.slice(name.lastIndexOf("@"))}`;
}
