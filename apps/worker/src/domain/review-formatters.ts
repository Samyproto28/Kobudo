import type { Severity } from "@kobudo/rules";
import type { HeadSha, ObservedFinding } from "./review-types.js";

export const REVIEW_COMMENT_MARKER = "<!-- kobudo-security:review -->";

export interface CommentPresentation {
  readonly marker: string;
  readonly body: string;
}

const SEVERITY_ORDER: readonly Severity[] = ["high", "medium", "low"];

const SEVERITY_PRESENTATION: Readonly<Record<Severity, { readonly icon: string; readonly label: string }>> = {
  high: { icon: "🔴", label: "Alta" },
  medium: { icon: "🟠", label: "Media" },
  low: { icon: "🟡", label: "Baja" },
};

function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function renderReviewComment(input: {
  readonly headSha: HeadSha;
  readonly filesReviewed: number;
  readonly activeFindings: readonly ObservedFinding[];
}): CommentPresentation {
  const filesLabel = `${input.filesReviewed} ${input.filesReviewed === 1 ? "archivo revisado" : "archivos revisados"}`;
  const lines: string[] = [
    REVIEW_COMMENT_MARKER,
    "## Revisión de PR",
    "",
    "Comentario único de Kobudo Security.",
    "",
  ];

  if (input.activeFindings.length === 0) {
    lines.push(
      `Revisión de PR completada sin hallazgos en el diff actual (${filesLabel}).`,
    );
    lines.push("");
    lines.push("Las reglas deterministas no encontraron Hallazgos activos en este diff.");
    return { marker: REVIEW_COMMENT_MARKER, body: lines.join("\n") };
  }

  lines.push(`Head revisado: \`${input.headSha}\` (${filesLabel}).`);
  lines.push("");
  lines.push(`Hallazgos activos: ${input.activeFindings.length}.`);

  const ordered = [...input.activeFindings].sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      compareStrings(a.file, b.file) ||
      a.line - b.line ||
      compareStrings(a.ruleId, b.ruleId) ||
      compareStrings(a.id, b.id),
  );

  for (const severity of SEVERITY_ORDER) {
    const group = ordered.filter((finding) => finding.severity === severity);
    if (group.length === 0) continue;
    const presentation = SEVERITY_PRESENTATION[severity];
    lines.push("");
    lines.push(`### ${presentation.icon} ${presentation.label} (${group.length})`);

    for (const finding of group) {
      lines.push("");
      lines.push(`#### ${presentation.icon} ${presentation.label}: ${finding.title}`);
      lines.push("");
      lines.push(`- **Regla:** \`${finding.ruleId}\``);
      lines.push(`- **Ubicación:** \`${finding.file}:${finding.line}\``);
      lines.push(`- **Explicación:** ${finding.explanation}`);
      lines.push(`- **Impacto:** ${finding.impact}`);
    }
  }

  return { marker: REVIEW_COMMENT_MARKER, body: lines.join("\n") };
}
