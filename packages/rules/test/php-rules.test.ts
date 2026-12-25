import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput, type RuleFinding } from "../src/index.js";
import { createMulberryRng, pick } from "./helpers.js";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

function phpFile(
  path: string,
  texts: readonly string[],
  startLine = 1,
): DiffInput["files"][number] {
  return {
    path,
    addedLines: texts.map((text, index) => ({ line: startLine + index, text })),
  };
}

interface FindingProjection {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly normalized: string;
  readonly occurrence: number;
}

function project(findings: readonly RuleFinding[]): readonly FindingProjection[] {
  return findings.map((finding) => ({
    ruleId: finding.ruleId,
    file: finding.file,
    line: finding.line,
    severity: finding.severity,
    normalized: finding.pattern.normalized,
    occurrence: finding.pattern.occurrence,
  }));
}

const JS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;

describe("php-dynamic-code-execution", () => {
  it("flags eval calls outside comments and strings, including global and multiline forms", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/eval.php", [
          "eval($payload);",
          "\\eval(userFunction());",
          "EVAL ($otherPayload);",
          "eval(",
          "  $multilinePayload",
          ");",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval.php",
        line: 2,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 2,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval.php",
        line: 3,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 3,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval.php",
        line: 4,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 4,
      },
    ]);

    const first = findings[0];
    if (first === undefined) throw new Error("expected eval finding");
    expect(first.title).toBe("Ejecución dinámica de código");
    expect(first.explanation).toBe(
      "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
    );
    expect(first.impact).toBe(
      "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en el servidor.",
    );
    expect("normalizedPattern" in first).toBe(false);
    expect(first.pattern.ruleId).toBe("php-dynamic-code-execution");
  });

  it("ignores eval inside comments, strings, heredocs, nowdocs and unrelated calls", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/eval-safe.php", [
          "// eval($commentLine);",
          "# eval($hashComment);",
          "/* eval($blockComment); */",
          "$single = 'eval($singleQuoted)';",
          '$double = "eval($doubleQuoted)";',
          "$obj->eval($payload);",
          "$obj?->eval($payload);",
          "SomeClass::eval($payload);",
          "function eval($payload) { return $payload; }",
          "$evaluation = evaluate($payload);",
          '$name = "eval($interpolated)";',
          "$now = <<<'NOWDOC'",
          "eval($nowdocBody)",
          "NOWDOC;",
          "$heredoc = <<<HEREDOC",
          "eval($heredocBody)",
          "HEREDOC;",
          '$escaped = "say \\" eval($escapedDouble) \\" done";',
          "$escapedSingle = 'it\\'s eval($escapedSingle) here';",
          "$tagged = \"<?php eval($insideString); ?>\";",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("carries multiline block comments and strings across contiguous lines and resets state at gaps", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/eval-gaps.php",
          addedLines: [
            { line: 1, text: "/* comment starts" },
            { line: 2, text: "eval($insideComment);" },
            { line: 3, text: "*/ eval($afterComment);" },
            { line: 4, text: '$text = "unclosed string' },
            { line: 5, text: "eval($insideString);" },
            { line: 8, text: "eval($afterGap);" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval-gaps.php",
        line: 3,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/eval-gaps.php",
        line: 8,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 2,
      },
    ]);
  });

  it("does not flag a call truncated by a gap in added line numbers", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/eval-truncated.php",
          addedLines: [
            { line: 1, text: "eval(" },
            { line: 5, text: "$payload);" },
          ],
        },
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("treats PHP 8 attributes as code before a same-line eval call", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/attributes.php", ["#[Attr] function run($x) { eval($x); }"]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/attributes.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
    ]);
  });

  it("flags eval calls next to PHP tags", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/tags.php",
          addedLines: [
            { line: 1, text: "<?php eval($payload); ?>" },
            { line: 2, text: "<?= system($cmd) ?>" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/tags.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/tags.php",
        line: 2,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });
});

describe("PHP tags", () => {
  it("treats content outside PHP tags as HTML text with no findings", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/template.php", [
          "<p>Do not call eval($user)</p>",
          "<script>system($cmd); shell_exec($other);</script>",
          "<?php echo 1; ?><p>system($cmd)</p>",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("treats tagless HTML markup as HTML text with no findings", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/template-only.php", [
          "<p>Do not call eval($user)</p>",
          "<script>system($cmd); shell_exec($other);</script>",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("ignores plain text before the first PHP tag in a block", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/template-text.php", [
          "Plain text eval($user) outside PHP",
          "<?php echo 1; ?>",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("detects calls inside mixed and repeated PHP tags", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/mixed.php", [
          "<p>text before</p><?php eval($payload); ?>",
          '<?php $x = "?> eval($insideString);"; ?>',
          "<?PHP \\eval($upperTag); ?>",
          "<?= system($cmd) ?>",
          "<?php // comment with ?> is not a close tag",
          "eval($afterCommentCloseTag); ?>",
          "<p>html between</p>",
          "<?php shell_exec($cmd); ?>",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/mixed.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/mixed.php",
        line: 3,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 2,
      },
      {
        ruleId: "php-command-injection",
        file: "app/mixed.php",
        line: 4,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/mixed.php",
        line: 6,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 3,
      },
      {
        ruleId: "php-command-injection",
        file: "app/mixed.php",
        line: 8,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("keeps closing tags inside comments, strings and heredocs as content", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/tag-content.php", [
          "<?php",
          '$s = "line ?> eval($inString);";',
          "$h = <<<TXT",
          "?> eval($inHeredoc);",
          "TXT;",
          "/* ?> eval($inBlockComment); */",
          "// ?> eval($inLineComment);",
          "eval($realCall);",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/tag-content.php",
        line: 8,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
    ]);
  });

  it("resets lexical and tag state at added-line gaps and analyzes tagless hunks", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/tag-gaps.php",
          addedLines: [
            { line: 1, text: "<?php" },
            { line: 2, text: '$text = "unterminated' },
            { line: 5, text: "eval($afterGap);" },
            { line: 9, text: "<?php eval($taggedAfterGap); ?>" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/tag-gaps.php",
        line: 5,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/tag-gaps.php",
        line: 9,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 2,
      },
    ]);
  });
});

describe("tagless PHP diff snippets", () => {
  it("flags tagless system and eval snippets at high line numbers", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/existing-eval.php",
          addedLines: [{ line: 42, text: "eval($payload);" }],
        },
        {
          path: "app/existing-system.php",
          addedLines: [{ line: 42, text: "system($cmd);" }],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/existing-eval.php",
        line: 42,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/existing-system.php",
        line: 42,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("flags tagless contiguous lines inside an existing PHP block", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/existing-block.php", ["$x = 1;", "system($cmd);"]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/existing-block.php",
        line: 2,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("flags tagless calls in a second hunk after a gap in the same file", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/existing-hunks.php",
          addedLines: [
            { line: 10, text: "$x = 1;" },
            { line: 11, text: "system($first);" },
            { line: 42, text: "eval($payload);" },
            { line: 43, text: "shell_exec($second);" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/existing-hunks.php",
        line: 11,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/existing-hunks.php",
        line: 42,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/existing-hunks.php",
        line: 43,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("ignores HTML markup in one hunk without hiding tagless code in another hunk", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/template-hunks.php",
          addedLines: [
            { line: 10, text: "<p>Do not call eval($user)</p>" },
            { line: 42, text: "system($cmd);" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/template-hunks.php",
        line: 42,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
    ]);
  });
});

describe("php-command-injection", () => {
  const commandFinding = (
    line: number,
    normalized: string,
    occurrence: number,
  ): FindingProjection => ({
    ruleId: "php-command-injection",
    file: "app/commands.php",
    line,
    severity: "high",
    normalized,
    occurrence,
  });

  it("flags execution functions called with non-literal arguments", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/commands.php", [
          "shell_exec($cmd);",
          'system($_GET["cmd"]);',
          "exec($cmd, $output);",
          "passthru($command);",
          'popen($cmd, "r");',
          "proc_open($cmd, $descriptors, $pipes);",
          "\\exec($cmd);",
          "SYSTEM($cmd);",
          'shell_exec("ls " . $dir);',
          'system("ls $dir");',
          'system("ls {$dir}");',
          'proc_open(["sh", "-c", $cmd], $descriptors, $pipes);',
          "shell_exec(",
          "  $multilineCommand",
          ");",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      commandFinding(1, "php:shell_exec:dynamic-command", 1),
      commandFinding(2, "php:system:dynamic-command", 1),
      commandFinding(3, "php:exec:dynamic-command", 1),
      commandFinding(4, "php:passthru:dynamic-command", 1),
      commandFinding(5, "php:popen:dynamic-command", 1),
      commandFinding(6, "php:proc_open:dynamic-command", 1),
      commandFinding(7, "php:exec:dynamic-command", 2),
      commandFinding(8, "php:system:dynamic-command", 2),
      commandFinding(9, "php:shell_exec:dynamic-command", 2),
      commandFinding(10, "php:system:dynamic-command", 3),
      commandFinding(11, "php:system:dynamic-command", 4),
      commandFinding(12, "php:proc_open:dynamic-command", 2),
      commandFinding(13, "php:shell_exec:dynamic-command", 3),
    ]);

    const first = findings[0];
    if (first === undefined) throw new Error("expected command finding");
    expect(first.title).toBe("Inyección de comandos");
    expect(first.explanation).toBe(
      "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
    );
    expect(first.impact).toBe(
      "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
    );
    expect("normalizedPattern" in first).toBe(false);
  });

  it("detects interpolation in heredocs but ignores literal heredocs and nowdocs", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/heredoc.php",
          addedLines: [
            { line: 1, text: "shell_exec(<<<CMD" },
            { line: 2, text: "ls $dir" },
            { line: 3, text: "CMD" },
            { line: 4, text: ");" },
            { line: 5, text: "shell_exec(<<<'RAW'" },
            { line: 6, text: "ls $dir" },
            { line: 7, text: "RAW" },
            { line: 8, text: ");" },
            { line: 9, text: "shell_exec(<<<PLAIN" },
            { line: 10, text: "ls -la" },
            { line: 11, text: "PLAIN" },
            { line: 12, text: ");" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/heredoc.php",
        line: 1,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("ignores literals, comments, strings, unrelated methods, declarations, callables and literal heredocs", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/safe-commands.php", [
          "// system($comment);",
          "# exec($hashComment);",
          "/* shell_exec($blockComment); */",
          '$note = "system($stringCall)";',
          "$single = 'exec($singleQuoted)';",
          '$escaped = "say \\" system($escapedDouble) \\" done";',
          "$escapedSingle = 'it\\'s exec($escapedSingle) here';",
          'shell_exec("ls -la");',
          "system('whoami');",
          'passthru("ls " . " -la");',
          'exec("git status", $output);',
          'popen("ls", $mode);',
          'proc_open("ls", $descriptors, $pipes);',
          'proc_open(["ls", "-la"], $descriptors, $pipes);',
          "exec(('ls'));",
          '$process->exec($cmd);',
          "$process?->system($cmd);",
          "Process::exec($cmd);",
          "function exec($cmd) { return $cmd; }",
          "function &shell_exec($cmd) { return $cmd; }",
          "exec(...);",
          "system();",
          "my_exec($cmd);",
          "exec_wrapper($cmd);",
          "Some\\exec($cmd);",
          "$x = <<<CMD",
          "system($insideHeredoc)",
          "CMD;",
          "$y = <<<'NOWDOC'",
          "exec($insideNowdoc)",
          "NOWDOC;",
          "shell_exec(<<<LIT",
          "ls -la",
          "LIT",
          ");",
          "shell_exec(<<<'RAW'",
          "ls $dir",
          "RAW",
          ");",
          "$safe = new class { public function system($cmd) { return $cmd; } };",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("handles PHP 8 named arguments for literal and dynamic commands", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/named-args.php", [
          'system(command: "ls");',
          "shell_exec(command: $cmd);",
        ]),
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/named-args.php",
        line: 2,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("resets multiline state at gaps and never joins a call across a gap", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/command-gaps.php",
          addedLines: [
            { line: 1, text: '$text = "unterminated' },
            { line: 4, text: "system($afterStringGap);" },
            { line: 5, text: "/* comment" },
            { line: 6, text: "exec($insideComment);" },
            { line: 7, text: "*/ shell_exec($afterComment);" },
          ],
        },
        {
          path: "app/command-truncated.php",
          addedLines: [
            { line: 1, text: "system(" },
            { line: 5, text: "$cmd);" },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/command-gaps.php",
        line: 4,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/command-gaps.php",
        line: 7,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
    ]);
  });
});

describe("PHP rules integration in analyzeDiff", () => {
  it("only dispatches PHP rules to .php files and JS rules to TS/JS files", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "app/handler.php",
          addedLines: [
            {
              line: 1,
              text: 'eval($_GET["x"]); el.innerHTML = html; execSync(cmd); system($cmd);',
            },
          ],
        },
        {
          path: "src/handler.ts",
          addedLines: [
            { line: 1, text: "eval(input); el.innerHTML = html; system($cmd);" },
          ],
        },
        {
          path: "scripts/tool.py",
          addedLines: [{ line: 1, text: "eval(input); system($cmd);" }],
        },
        {
          path: "db/migrate.sql",
          addedLines: [{ line: 1, text: "eval(input); system($cmd);" }],
        },
        {
          path: "README.md",
          addedLines: [{ line: 1, text: "eval(input); system($cmd);" }],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-command-injection",
        file: "app/handler.php",
        line: 1,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/handler.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "py-dynamic-code-execution",
        file: "scripts/tool.py",
        line: 1,
        severity: "high",
        normalized: "py:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "js-dynamic-code-execution",
        file: "src/handler.ts",
        line: 1,
        severity: "high",
        normalized: "eval:call",
        occurrence: 1,
      },
      {
        ruleId: "js-unsafe-html-sink",
        file: "src/handler.ts",
        line: 1,
        severity: "high",
        normalized: "innerHTML:dynamic-value",
        occurrence: 1,
      },
    ]);
  });

  it("dedupes PHP findings per rule, file, pattern and line and assigns stable occurrences", () => {
    const lines = [
      { line: 5, text: "system($b);" },
      { line: 2, text: "eval($a); eval($b);" },
      { line: 4, text: "shell_exec($a); shell_exec($b);" },
      { line: 2, text: "eval($dup);" },
      { line: 3, text: "system($c); shell_exec($d);" },
    ];

    const first = analyzeDiff(diff([{ path: "app/dedupe.php", addedLines: lines }]));
    const second = analyzeDiff(
      diff([{ path: "app/dedupe.php", addedLines: [...lines].reverse() }]),
    );

    const expected: readonly FindingProjection[] = [
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/dedupe.php",
        line: 2,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/dedupe.php",
        line: 3,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/dedupe.php",
        line: 3,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "app/dedupe.php",
        line: 4,
        severity: "high",
        normalized: "php:shell_exec:dynamic-command",
        occurrence: 2,
      },
      {
        ruleId: "php-command-injection",
        file: "app/dedupe.php",
        line: 5,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 2,
      },
    ];

    expect(project(first)).toEqual(expected);
    expect(second).toEqual(first);
  });

  it("matches the approval fixture for PHP findings", () => {
    const findings = analyzeDiff(
      diff([
        {
          path: "api/orders.php",
          addedLines: [
            { line: 1, text: "<?php" },
            { line: 2, text: "// eval($ignoredComment);" },
            { line: 3, text: '$orderId = $_GET["order"];' },
            { line: 4, text: "eval($orderId);" },
            { line: 5, text: 'system("ls " . $orderId);' },
            { line: 6, text: 'shell_exec("ls -la");' },
            { line: 7, text: "$note = <<<'TXT'" },
            { line: 8, text: "eval($insideNowdoc)" },
            { line: 9, text: "TXT;" },
          ],
        },
        {
          path: "api/report.php",
          addedLines: [
            { line: 10, text: "passthru($command);" },
            { line: 11, text: 'echo "done";' },
          ],
        },
      ]),
    );

    expect(project(findings)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "api/orders.php",
        line: 4,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "api/orders.php",
        line: 5,
        severity: "high",
        normalized: "php:system:dynamic-command",
        occurrence: 1,
      },
      {
        ruleId: "php-command-injection",
        file: "api/report.php",
        line: 10,
        severity: "high",
        normalized: "php:passthru:dynamic-command",
        occurrence: 1,
      },
    ]);
  });

  it("emits canonical PHP descriptors with no raw code and high severity", () => {
    const findings = analyzeDiff(
      diff([
        phpFile("app/secret.php", [
          "eval($secretPhpPayload);",
          'system("rm -rf " . $secretPhpDir);',
          'shell_exec("cat $secretPhpPath");',
          "proc_open($secretPhpCommand, $descriptors, $pipes);",
        ]),
      ]),
    );

    expect(findings).toHaveLength(4);
    for (const finding of findings) {
      expect(finding.severity).toBe("high");
      expect(finding.title.length).toBeGreaterThan(0);
      expect(finding.explanation.length).toBeGreaterThan(0);
      expect(finding.impact.length).toBeGreaterThan(0);
      expect("normalizedPattern" in finding).toBe(false);
      expect(finding.pattern.normalized).toMatch(/^php:[a-z_]+:(?:call|dynamic-command)$/);
      expect(finding.pattern.normalized).not.toContain("secretPhp");
      expect(finding.pattern.normalized).not.toContain("rm -rf");
      expect(finding.pattern.normalized).not.toContain("$");
      expect(finding.pattern.ruleId).toBe(finding.ruleId);
    }
  });

  it("never throws or flags on unclosed comments, strings, heredocs and truncated calls", () => {
    const inputs: readonly DiffInput[] = [
      diff([phpFile("app/unclosed.php", ["/* eval($x);"])]),
      diff([phpFile("app/unclosed.php", ['$s = "eval($x);'])]),
      diff([phpFile("app/unclosed.php", ["$s = 'eval($x);"])]),
      diff([phpFile("app/unclosed.php", ["$h = <<<EOT", "eval($x);"])]),
      diff([phpFile("app/unclosed.php", ["$h = <<<'EOT'", "eval($x);"])]),
      diff([phpFile("app/unclosed.php", ["system($cmd"])]),
      diff([phpFile("app/unclosed.php", ["eval($x"])]),
    ];

    for (const input of inputs) {
      expect(() => analyzeDiff(input)).not.toThrow();
      expect(analyzeDiff(input)).toEqual([]);
    }

    const withCompleteCall = analyzeDiff(
      diff([phpFile("app/unclosed.php", ["eval($ok);", "/* trailing comment"])]),
    );
    expect(project(withCompleteCall)).toEqual([
      {
        ruleId: "php-dynamic-code-execution",
        file: "app/unclosed.php",
        line: 1,
        severity: "high",
        normalized: "php:eval:call",
        occurrence: 1,
      },
    ]);
  });
});

const FUZZ_BASES = [
  "app/ñandú",
  "src/😀",
  "dir/weird name",
  "handlers/auth",
  "package.php.d",
  "a",
];

const FUZZ_EXTENSIONS = [
  ".php",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".sql",
  ".md",
  ".txt",
  ".PHP",
  ".php.bak",
  "",
];

const FUZZ_SNIPPETS = [
  "eval($payload);",
  "\\eval($payload);",
  "EVAL ($payload);",
  "// eval($payload);",
  "# eval($payload);",
  "/* eval($payload); */",
  "/* open comment",
  "eval($insideComment);",
  "*/ eval($afterComment);",
  '$text = "unterminated $payload',
  "eval($insideString);",
  "$text = 'single $payload';",
  '$q = "escaped \\" eval($x)";',
  "system($cmd);",
  'shell_exec("ls " . $cmd);',
  'system("ls $dir");',
  'exec("ls -la");',
  'proc_open(["sh", "-c", $cmd], $d, $p);',
  "passthru(<<<CMD",
  "ls $dir",
  "CMD",
  ");",
  "$now = <<<'RAW'",
  "exec($nowdocBody)",
  "RAW;",
  "$h = <<<EOT",
  "unclosed heredoc $x",
  "$obj->exec($cmd);",
  "Foo::system($cmd);",
  "function exec($cmd) { return 1; }",
  "exec(...);",
  "<?php eval($tagged); ?>",
  "?>",
  "<?= system($cmd) ?>",
  "eval(input);",
  "el.innerHTML = html;",
  "exec(cmd); execSync(cmd);",
  "const x = `unterminated ${value}",
  "// comment",
  "ñandú eval($unicode);",
  "😀 system($emoji);",
  "   ",
  "",
  "/*",
  '"',
  "'",
  "<<<EOT",
  "eval(",
  "$payload);",
  "eval($x); system($y);",
];

const ALLOWED_NORMALIZED = new Set([
  "eval:call",
  "new-function:call",
  "child_process.exec:dynamic-command",
  "child_process.execSync:dynamic-command",
  "innerHTML:dynamic-value",
  "outerHTML:dynamic-value",
  "insertAdjacentHTML:dynamic-value",
  "dangerouslySetInnerHTML:dynamic-value",
  "php:eval:call",
  "php:shell_exec:dynamic-command",
  "php:system:dynamic-command",
  "php:exec:dynamic-command",
  "php:passthru:dynamic-command",
  "php:popen:dynamic-command",
  "php:proc_open:dynamic-command",
  "py:eval:call",
  "py:exec:call",
  "py:compile:call",
  "py:os.system:dynamic-command",
  "py:os.popen:dynamic-command",
  "py:subprocess.run:dynamic-command",
  "py:subprocess.Popen:dynamic-command",
  "py:subprocess.call:dynamic-command",
  "py:subprocess.check_call:dynamic-command",
  "py:subprocess.check_output:dynamic-command",
  "sql:table-public:no-rls",
  "sql:policy:using-true:anon",
  "sql:policy:using-true:authenticated",
  "sql:policy:using-true:public",
  "sql:policy:with-check-true:anon",
  "sql:policy:with-check-true:authenticated",
  "sql:policy:with-check-true:public",
  "sql:migration:disable-rls",
  "sql:migration:drop-policy",
]);

function generateFuzzInput(rng: () => number): DiffInput {
  const fileCount = Math.floor(rng() * 5);
  const files: DiffInput["files"][number][] = [];

  for (let fileIndex = 0; fileIndex < fileCount; fileIndex++) {
    const path = `${pick(rng, FUZZ_BASES)}-${fileIndex}${pick(rng, FUZZ_EXTENSIONS)}`;
    const lineCount = Math.floor(rng() * 9);
    const contiguous = rng() < 0.5;
    let cursor = 1 + Math.floor(rng() * 30);
    const addedLines: { line: number; text: string }[] = [];

    for (let lineIndex = 0; lineIndex < lineCount; lineIndex++) {
      let lineNumber: number;
      if (contiguous) {
        lineNumber = cursor;
        cursor += 1;
      } else {
        lineNumber = 1 + Math.floor(rng() * 40);
        const previous = addedLines[addedLines.length - 1];
        if (previous !== undefined && rng() < 0.15) lineNumber = previous.line;
      }
      addedLines.push({ line: lineNumber, text: pick(rng, FUZZ_SNIPPETS) });
    }

    if (rng() < 0.5) addedLines.reverse();
    files.push({ path, addedLines });
  }

  return { files };
}

function compareFindings(a: RuleFinding, b: RuleFinding): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.line !== b.line) return a.line - b.line;
  if (a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
  if (a.pattern.normalized !== b.pattern.normalized) {
    return a.pattern.normalized < b.pattern.normalized ? -1 : 1;
  }
  return 0;
}

describe("seeded property/fuzz on arbitrary DiffInput", () => {
  it("never throws and preserves determinism, order, dedupe, occurrence and canonical descriptors", () => {
    for (let seed = 1; seed <= 120; seed++) {
      const rng = createMulberryRng(seed);
      const input = generateFuzzInput(rng);

      expect(
        () => analyzeDiff(input),
        `seed ${seed} should not throw`,
      ).not.toThrow();
      const findings = analyzeDiff(input);

      expect(analyzeDiff(input), `seed ${seed} determinism`).toEqual(findings);
      expect(
        analyzeDiff({ files: [...input.files].reverse() }),
        `seed ${seed} input order independence`,
      ).toEqual(findings);

      for (let index = 1; index < findings.length; index++) {
        const previous = findings[index - 1];
        const current = findings[index];
        if (previous === undefined || current === undefined) continue;
        expect(
          compareFindings(previous, current),
          `seed ${seed} ordering at ${index}`,
        ).toBeLessThanOrEqual(0);
      }

      const seenKeys = new Set<string>();
      const occurrences = new Map<string, number>();

      for (const finding of findings) {
        const uniqueKey = [
          finding.ruleId,
          finding.file,
          String(finding.line),
          finding.pattern.normalized,
        ].join("\u0000");
        expect(seenKeys.has(uniqueKey), `seed ${seed} dedupe`).toBe(false);
        seenKeys.add(uniqueKey);

        expect(finding.severity, `seed ${seed} severity`).toBe("high");
        expect(finding.pattern.ruleId, `seed ${seed} pattern rule`).toBe(finding.ruleId);
        expect("normalizedPattern" in finding, `seed ${seed} leak`).toBe(false);
        expect(
          ALLOWED_NORMALIZED.has(finding.pattern.normalized),
          `seed ${seed} descriptor ${finding.pattern.normalized}`,
        ).toBe(true);
        expect(finding.pattern.normalized, `seed ${seed} raw code`).not.toMatch(
          /[$\s"'`\\()]/,
        );

        const occurrenceKey = [
          finding.ruleId,
          finding.file,
          finding.pattern.normalized,
        ].join("\u0000");
        const expectedOccurrence = (occurrences.get(occurrenceKey) ?? 0) + 1;
        occurrences.set(occurrenceKey, expectedOccurrence);
        expect(
          finding.pattern.occurrence,
          `seed ${seed} occurrence for ${occurrenceKey}`,
        ).toBe(expectedOccurrence);

        const isPhp = finding.file.endsWith(".php");
        const isPy = finding.file.endsWith(".py");
        const isSql = finding.file.endsWith(".sql");
        const isJs = JS_EXTENSIONS.some((extension) => finding.file.endsWith(extension));
        expect(
          isPhp || isPy || isSql || isJs,
          `seed ${seed} unsupported path ${finding.file}`,
        ).toBe(true);
        if (isPhp) {
          expect(finding.ruleId.startsWith("php-"), `seed ${seed} php dispatch`).toBe(true);
        } else if (isPy) {
          expect(finding.ruleId.startsWith("py-"), `seed ${seed} py dispatch`).toBe(true);
        } else if (isSql) {
          expect(finding.ruleId.startsWith("sql-"), `seed ${seed} sql dispatch`).toBe(true);
        } else {
          expect(finding.ruleId.startsWith("js-"), `seed ${seed} js dispatch`).toBe(true);
        }
      }
    }
  });
});
