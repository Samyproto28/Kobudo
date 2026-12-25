import type { AddedLine, DiffInput } from "@kobudo/rules";

export interface PatchFileLike {
  readonly path: string;
  readonly patch: string | null;
}

interface HunkHeader {
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?:$|[ \t].*$)/;

export function normalizePullRequestDiff(files: readonly PatchFileLike[]): DiffInput {
  return {
    files: files.map((file) => ({
      path: file.path,
      addedLines: extractAddedLines(file.patch),
    })),
  };
}

export function extractAddedLines(patch: string | null): readonly AddedLine[] {
  if (typeof patch !== "string" || patch.length === 0) return [];

  const addedLines: AddedLine[] = [];
  let inHunk = false;
  let newLineNumber = 0;
  let oldRemaining = 0;
  let newRemaining = 0;

  for (const rawLine of patch.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith("@@")) {
      const header = parseHunkHeader(line);
      if (header === null) {
        inHunk = false;
        continue;
      }
      inHunk = true;
      newLineNumber = header.newStart;
      oldRemaining = header.oldCount;
      newRemaining = header.newCount;
      continue;
    }

    if (!inHunk) continue;

    if (line.startsWith("\\")) continue;

    if (line.startsWith("-")) {
      if (oldRemaining <= 0) {
        inHunk = false;
        continue;
      }
      oldRemaining--;
      if (oldRemaining === 0 && newRemaining === 0) inHunk = false;
      continue;
    }

    if (line.startsWith("+")) {
      if (newRemaining <= 0) {
        inHunk = false;
        continue;
      }
      addedLines.push({ line: newLineNumber, text: line.slice(1) });
      newRemaining--;
      newLineNumber++;
      if (oldRemaining === 0 && newRemaining === 0) inHunk = false;
      continue;
    }

    if (line.startsWith(" ") || line.length === 0) {
      if (oldRemaining <= 0 || newRemaining <= 0) {
        inHunk = false;
        continue;
      }
      oldRemaining--;
      newRemaining--;
      newLineNumber++;
      if (oldRemaining === 0 && newRemaining === 0) inHunk = false;
      continue;
    }

    inHunk = false;
  }

  return addedLines;
}

function parseHunkHeader(line: string): HunkHeader | null {
  const match = HUNK_HEADER.exec(line);
  if (match === null) return null;
  const oldStart = parseRangeNumber(match[1]);
  const oldCount = match[2] === undefined ? 1 : parseRangeNumber(match[2]);
  const newStart = parseRangeNumber(match[3]);
  const newCount = match[4] === undefined ? 1 : parseRangeNumber(match[4]);
  if (oldStart === null || oldCount === null || newStart === null || newCount === null) {
    return null;
  }
  if (!isValidRange(oldStart, oldCount) || !isValidRange(newStart, newCount)) return null;
  return { oldCount, newStart, newCount };
}

function parseRangeNumber(text: string | undefined): number | null {
  if (text === undefined) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function isValidRange(start: number, count: number): boolean {
  if (start === 0) return count === 0;
  if (count === 0) return true;
  return start <= Number.MAX_SAFE_INTEGER - count + 1;
}
