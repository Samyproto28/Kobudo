# 13: Normalizador de diff reforzado y property/fuzz del parser de patch

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El refuerzo de `apps/worker/src/domain/diff-normalizer.ts` (`normalizePullRequestDiff`/`extractAddedLines`) y su cobertura de bordes, property/fuzz en el Seam 2, manteniendo la misma salida `DiffInput` (path + `addedLines`), sin agregar un parser nuevo al worker, sin nuevas dependencias y sin persistir ni loguear diff/código. Cubre patches CRLF, `\ No newline at end of file`, hunks sin conteo o malformados, archivos nuevos/renombrados/borrados/binarios/sin patch, líneas `+`/`-`/contexto y huecos entre hunks. No incluye snapshots ni re-chequeo de reglas nuevas (tickets 08–12) ni la actualización de verify (ticket 14).

**Blocked by:** None (can start immediately).

**Status:** resolved

**Test/seam:** Seam 2, normalización de patch — property/fuzz y regresiones sobre `normalizePullRequestDiff` dentro del flujo con `GitHubGateway` fake y Postgres/PGlite de prueba; no agrega seams nuevos.

- [x] `normalizePullRequestDiff` conserva el contrato exacto de salida `DiffInput` (`path` + `addedLines`) y sigue procesando solo líneas agregadas; el comportamiento y los tests existentes de re-chequeo/primera pasada no cambian.
- [x] El normalizador maneja de forma determinista CRLF, `\ No newline at end of file`, hunk headers con conteo omitido (`@@ -1 +1 @@`) o malformados, múltiples hunks y huecos con números de línea nuevos correctos, archivos nuevos/renombrados/borrados/binarios/sin patch (`patch: null`), líneas que empiezan con `+++`/`---`/`@@` dentro de un hunk según la semántica del patch y patches vacíos; nunca lanza ni inventa líneas agregadas.
- [x] Cualquier bug encontrado en los bordes se corrige en `diff-normalizer.ts` sin agregar otro parser, sin cambiar el tipo `DiffInput` y sin dependencias nuevas.
- [x] Seam 2: property/fuzz reproducible con generadores sembrados sobre patches sintéticos (CRLF, hunks sin conteo/malformados, líneas vacías/Unicode, archivos de todos los tipos, huecos) verifica determinismo, solo líneas agregadas, números de línea coherentes con los hunks y ausencia de excepciones; se incluyen fixtures de regresión específicos para cada borde corregido.
- [x] Privacidad: el diff y el código permanecen solo en memoria; la base, los logs capturados, la analítica y la evidencia no persisten diff, patch crudo ni código; los tests de privacidad existentes siguen pasando.
- [x] Sin cambios de esquema, tablas, puertos, jobs, reglas de `packages/rules`, dependencias de runtime ni conexiones externas; no depende de los tickets 08–12 y no incluye sus snapshots/re-chequeo ni la verificación staging.

## Comments

- 2026-12-25: Merged `ticket/13-diff-normalizer` into `slice-1-extension` in merge commit `7ab5289` (`merge: ticket 13 diff normalizer`), no conflicts; diff normalizer hardening and property/fuzz coverage landed in `apps/worker/src/domain/diff-normalizer.ts` and `apps/worker/test/diff-normalizer.test.ts` only, output contract `DiffInput` and existing recheck/first-pass behavior preserved. Validation on merged branch: `pnpm run build:rules && pnpm --filter @kobudo/worker typecheck` clean; targeted worker tests `test/diff-normalizer.test.ts test/privacy-audit.test.ts test/recheck-lifecycle.test.ts` passed (3 files, 37 tests).
