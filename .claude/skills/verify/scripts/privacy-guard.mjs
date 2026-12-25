// Pure offline privacy guard for verify harness output and evidence.
// Reports only categories and counts; it never returns or logs matched text.

export const PRIVACY_CATEGORIES = Object.freeze([
  'raw-code',
  'raw-sql',
  'diff',
  'secret-token',
  'connection-string',
  'fixture-fragment',
]);

const CATEGORY_PATTERNS = Object.freeze({
  'raw-code': Object.freeze([
    /\b(?:eval|exec|execSync|shell_exec|passthru|proc_open|popen|system|compile)\s*\(/,
    /\b(?:innerHTML|outerHTML)\s*(?:=|\+=)/,
    /\bnew\s+Function\s*\(/,
    /\binsertAdjacentHTML\s*\(/,
    /\bdangerouslySetInnerHTML\b/,
    /\b(?:process\.env|import\.meta\.env|os\.environ|os\.getenv)\b/,
    /\b(?:subprocess\.(?:run|Popen|call|check_call|check_output)|os\.(?:system|popen))\b/,
    /<\?php\b/i,
    /\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=/,
    /\bfunction\s+[A-Za-z_$][\w$]*\s*\(/,
    /\bdef\s+[A-Za-z_]\w*\s*\(/,
    /\bfrom\s+(?:os|subprocess)\s+import\b/,
    /\bimport\s+(?:os|subprocess)\b/,
    /\b[A-Za-z_$][\w$]*->[A-Za-z_]\w*/,
    /\$[A-Za-z_]\w*/,
  ]),
  'raw-sql': Object.freeze([
    /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:UNLOGGED\s+|TEMP(?:ORARY)?\s+)?(?:TABLE|POLICY|FUNCTION|PROCEDURE)\b/i,
    /\bALTER\s+(?:TABLE|POLICY|DEFAULT\s+PRIVILEGES)\b/i,
    /\bDROP\s+POLICY\b/i,
    /\bGRANT\s+(?:ALL|[A-Z]+(?:\s*,\s*[A-Z]+)*)\s+ON\b/i,
    /\bSECURITY\s+DEFINER\b/i,
    /\bSET\s+search_path\b/i,
    /\bUSING\s*\(\s*true\s*\)/i,
    /\bWITH\s+CHECK\s*\(\s*true\s*\)/i,
    /\b(?:ENABLE|DISABLE)\s+ROW\s+LEVEL\s+SECURITY\b/i,
    /\b(?:INSERT\s+INTO|SELECT\s+[\s\S]{1,80}\bFROM|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i,
  ]),
  diff: Object.freeze([
    /^diff --git /m,
    /^@@ /m,
    /^\+\+\+ /m,
    /^--- /m,
    /^\\ No newline at end of file/m,
    /^\+[^\s+]/m,
    /\\n@@ /,
    /\\n\+[^\s+]/,
  ]),
  'secret-token': Object.freeze([
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bsk-[A-Za-z0-9_-]{16,}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
    /(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["']?[A-Za-z0-9_\-./+]{12,}/i,
    /\bservice_role\b/,
    /(?:service_role|anon_key)_synthetic[0-9A-Za-z_-]*/i,
  ]),
  'connection-string': Object.freeze([
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|mssql|sqlserver):\/\//i,
    /\bhttps?:\/\/[^\s/@:'"]+:[^\s/@'"]+@/i,
  ]),
});

function collectStrings(value, out, seen) {
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (value === null || value === undefined || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, seen);
    return;
  }
  for (const key of Object.keys(value)) {
    collectStrings(value[key], out, seen);
  }
}

function countMatches(text, pattern) {
  const global = new RegExp(pattern.source, `${pattern.flags.replace(/g/g, '')}g`);
  const matches = text.match(global);
  return matches ? matches.length : 0;
}

export function detectForbiddenContent(value, options = {}) {
  const fragments = Array.isArray(options.forbiddenFragments)
    ? options.forbiddenFragments.filter(
        (fragment) => typeof fragment === 'string' && fragment.length > 0,
      )
    : [];
  const strings = [];
  collectStrings(value, strings, new Set());

  const rawCounts = new Map();
  let fragmentMatches = 0;

  for (const text of strings) {
    for (const category of PRIVACY_CATEGORIES) {
      if (category === 'fixture-fragment') continue;
      for (const pattern of CATEGORY_PATTERNS[category]) {
        const count = countMatches(text, pattern);
        if (count > 0) {
          rawCounts.set(category, (rawCounts.get(category) ?? 0) + count);
        }
      }
    }
    for (const fragment of fragments) {
      if (text.includes(fragment)) fragmentMatches += 1;
    }
  }

  if (fragmentMatches > 0) rawCounts.set('fixture-fragment', fragmentMatches);
  const categories = PRIVACY_CATEGORIES.filter((category) => rawCounts.has(category));
  const counts = {};
  for (const category of categories) {
    counts[category] = rawCounts.get(category) ?? 0;
  }
  return {
    ok: categories.length === 0,
    categories,
    counts,
    fragmentMatches,
  };
}

function mergeReports(first, second) {
  const mergedCounts = {};
  for (const report of [first, second]) {
    for (const category of PRIVACY_CATEGORIES) {
      if (report.counts[category] === undefined) continue;
      mergedCounts[category] = (mergedCounts[category] ?? 0) + report.counts[category];
    }
  }
  const categories = PRIVACY_CATEGORIES.filter(
    (category) => mergedCounts[category] !== undefined,
  );
  return {
    ok: categories.length === 0,
    categories,
    counts: mergedCounts,
    fragmentMatches: first.fragmentMatches + second.fragmentMatches,
  };
}

export function formatPrivacyReport(report) {
  const parts = Object.entries(report.counts).map(
    ([category, count]) => `${category}:${count}`,
  );
  return `categories=${report.categories.join('|')} counts=${parts.join(',')}`;
}

export function privacyFailureMessage(context, report) {
  return `Privacy guard rejected ${context}: ${formatPrivacyReport(report)}`;
}

export function guardCheckPresentation({
  title,
  summary,
  forbiddenFragments = [],
}) {
  const report = detectForbiddenContent(
    { title, summary },
    { forbiddenFragments },
  );
  if (report.ok) return { ok: true, report, error: null };
  return {
    ok: false,
    report,
    error: privacyFailureMessage('Check output', report),
  };
}

function safeString(value, forbiddenFragments) {
  if (typeof value !== 'string') return null;
  return detectForbiddenContent(value, { forbiddenFragments }).ok ? value : null;
}

export function prepareEvidenceDocuments({
  result,
  summary,
  forbiddenFragments = [],
}) {
  let serializedResult = '';
  try {
    serializedResult = `${JSON.stringify(result, null, 2)}\n`;
  } catch {
    serializedResult = '';
  }
  const report = mergeReports(
    mergeReports(
      detectForbiddenContent(result, { forbiddenFragments }),
      detectForbiddenContent(serializedResult, { forbiddenFragments }),
    ),
    detectForbiddenContent(summary, { forbiddenFragments }),
  );
  if (report.ok) {
    return { ok: true, report, result, summary, error: null };
  }

  const error = privacyFailureMessage('evidence', report);
  const safeRunId = safeString(result?.runId, forbiddenFragments);
  const redactedResult = {
    ok: false,
    runId: safeRunId,
    startedAt: safeString(result?.startedAt, forbiddenFragments),
    finishedAt: safeString(result?.finishedAt, forbiddenFragments),
    evidenceDir: safeString(result?.evidenceDir, forbiddenFragments),
    assertions: [],
    evidence: {
      health: null,
      webhook: null,
      findingsPr: null,
      cleanPr: null,
      persistentFixtures: [],
      legacyFixtures: [],
      extensionRechecks: [],
    },
    cleanup: { closedPrs: [], deletedBranches: [], errors: [] },
    error,
    privacyGuard: {
      categories: report.categories,
      counts: report.counts,
    },
  };
  const lines = [
    '# Verification evidence — Slice 1 esqueleto',
    '',
    '- Result: FAIL',
  ];
  if (safeRunId !== null) lines.push(`- Run ID: ${safeRunId}`);
  lines.push(`- Error: ${error}`);
  lines.push(`- Privacy guard categories: ${report.categories.join(', ')}`);
  lines.push('');
  const redactedSummary = `${lines.join('\n')}\n`;
  return {
    ok: false,
    report,
    result: redactedResult,
    summary: redactedSummary,
    error,
  };
}
