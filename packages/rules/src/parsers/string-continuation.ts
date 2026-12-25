export function joinContinuedLines(raw: string): string {
  let result = "";
  let index = 0;
  while (index < raw.length) {
    const ch = raw.charAt(index);
    if (ch === "\\") {
      const next = raw.charAt(index + 1);
      if (next === "\n") {
        index += 2;
        continue;
      }
      if (next === "\r") {
        index += raw.charAt(index + 2) === "\n" ? 3 : 2;
        continue;
      }
      if (index + 1 < raw.length) {
        result += ch + next;
        index += 2;
        continue;
      }
    }
    result += ch;
    index++;
  }
  return result;
}
