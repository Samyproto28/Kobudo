import type { AddedLine, DiffInput } from "@kobudo/rules";

export interface PatchFileLike {
  readonly path: string;
  readonly patch: string | null;
}

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function normalizePullRequestDiff(files: readonly PatchFileLike[]): DiffInput {
  return {
    files: files.map((file) => ({
      path: file.path,
      addedLines: extractAddedLines(file.patch),
    })),
  };
}

export function extractAddedLines(patch: string | null): readonly AddedLine[] {
  if (patch === null || patch.length === 0) return [];

  const addedLines: AddedLine[] = [];
  let inHunk = false;
  let newLineNumber = 0;

  for (const rawLine of patch.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith("@@")) {
      const match = HUNK_HEADER.exec(line);
      const start = match?.[1];
      if (start === undefined) {
        inHunk = false;
        continue;
      }
      const parsedStart = Number(start);
      if (Number.isSafeInteger(parsedStart) && parsedStart >= 1) {
        newLineNumber = parsedStart;
        inHunk = true;
      } else {
        inHunk = false;
      }
      continue;
    }

    if (!inHunk) continue;

    if (line.startsWith("\\")) continue;
    if (line.startsWith("-")) continue;

    if (line.startsWith("+")) {
      addedLines.push({ line: newLineNumber, text: line.slice(1) });
      newLineNumber++;
      continue;
    }

    if (line.startsWith(" ")) {
      newLineNumber++;
      continue;
    }

    if (line.length === 0) {
      newLineNumber++;
    }
  }

  return addedLines;
}
