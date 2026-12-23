import type { Severity } from "@kobudo/rules";
import type { SafeErrorCode } from "./error-codes.js";
import type { HeadSha, ObservedFinding } from "./review-types.js";

export const REVIEW_COMMENT_MARKER = "<!-- kobudo-security:review -->";

export interface CommentPresentation {
  readonly marker: string;
  readonly body: string;
}

export type KobudoCheckState =
  | { readonly kind: "in_progress" }
  | { readonly kind: "no_findings"; readonly filesReviewed: number }
  | {
      readonly kind: "findings";
      readonly total: number;
      readonly bySeverity: Readonly<Record<Severity, number>>;
      readonly filesReviewed: number;
    }
  | { readonly kind: "inconclusive"; readonly reason: string };

export interface CheckPresentation {
  readonly status: "in_progress" | "completed";
  readonly conclusion?: "success" | "neutral";
  readonly title: string;
  readonly summary: string;
  readonly detailsUrl: string;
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
  const filesLabel = filesReviewedLabel(input.filesReviewed);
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

export function renderReviewCheck(input: {
  readonly state: KobudoCheckState;
  readonly detailsUrl: string;
}): CheckPresentation {
  const { state, detailsUrl } = input;

  if (state.kind === "in_progress") {
    return {
      status: "in_progress",
      title: "Revisión de PR en curso",
      summary: "Kobudo Security está revisando el diff actual de este PR.",
      detailsUrl,
    };
  }

  if (state.kind === "no_findings") {
    return {
      status: "completed",
      conclusion: "success",
      title: "Revisión de PR sin hallazgos",
      summary: `Se revisó el diff actual (${filesReviewedLabel(state.filesReviewed)}) sin hallazgos activos.`,
      detailsUrl,
    };
  }

  if (state.kind === "findings") {
    const totalLabel = state.total === 1 ? "1 hallazgo activo" : `${state.total} hallazgos activos`;
    return {
      status: "completed",
      conclusion: "neutral",
      title: "Revisión de PR con hallazgos",
      summary: `Se revisó el diff actual (${filesReviewedLabel(state.filesReviewed)}) y se encontraron ${totalLabel}. Por severidad: Alta ${state.bySeverity.high}, Media ${state.bySeverity.medium}, Baja ${state.bySeverity.low}.`,
      detailsUrl,
    };
  }

  return {
    status: "completed",
    conclusion: "neutral",
    title: "Inconcluso",
    summary: `La revisión del PR no pudo completarse. Motivo: ${state.reason}`,
    detailsUrl,
  };
}

const INCONCLUSIVE_REASONS: Readonly<Record<SafeErrorCode, string>> = {
  internal_error: "Ocurrió un error interno durante la revisión del PR.",
  webhook_invalid_payload: "El evento de GitHub no tuvo un formato válido para iniciar la revisión.",
  github_unavailable: "GitHub no estuvo disponible para completar la revisión del PR.",
  github_rate_limited: "GitHub limitó temporalmente las solicitudes durante la revisión del PR.",
  github_auth_failed: "La instalación de GitHub no pudo autenticarse para revisar el PR.",
  github_not_found: "No se encontró el Pull Request o su diff en GitHub.",
  github_permanent_error: "GitHub devolvió una respuesta que impidió completar la revisión del PR.",
  stale_head: "El head del Pull Request cambió antes de completar la revisión.",
  lease_expired: "El trabajo de revisión perdió su reserva antes de completar la revisión.",
  job_failed: "El trabajo de revisión falló antes de completar la revisión.",
};

export function inconclusiveReasonFor(errorCode: SafeErrorCode): string {
  return INCONCLUSIVE_REASONS[errorCode] ?? "No se pudo completar la revisión del PR.";
}

function filesReviewedLabel(filesReviewed: number): string {
  return `${filesReviewed} ${filesReviewed === 1 ? "archivo revisado" : "archivos revisados"}`;
}
