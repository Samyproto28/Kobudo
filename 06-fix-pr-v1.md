# Spec 06 — Fix PR en 1 clic (V1, IA-first): de hallazgo a PR draft con fix verificado

**Producto:** Kobudo Security · **Fecha:** 20-dic-2026 · **Versión:** 0.2 (**IA-first**, decisión del fundador)
**Fase:** **V1 — feature central.** Reemplaza para V1 el enfoque post-V1 de N2 en `01-escalera-autofix.md`; esa spec queda como referencia para N1 (post-launch) y para el N2 ampliado (sandbox de ejecución con tests/build, agente que corrige CI, más clases de fix).
**Depende de:** GitHub App V1, Check JSON y re-chequeo (E-Fix), tarjeta de fix (Spec 05), skill estática (Spec 07, fallback de agentes), motor de reglas + validador contextual, proveedor LLM, copia efímera aislada.
**Decisiones del fundador (20-dic-2026):**
1. La mínima fricción estilo Railway/CheckVibe es requisito desde el día 1: instalar una vez y arreglar desde el PR sin copiar prompts.
2. **IA en el parche (IA-first):** la IA escribe el parche para ampliar cobertura (multi-línea, contextual); las plantillas deterministas quedan solo como **fast path** para fixes mecánicos. No se usa el sandbox de ejecución como requisito: **sin sandbox de ejecución ni tests/build del repo en V1**; la verificación es estática (copia efímera aislada + re-corrido de reglas + re-análisis contextual).
3. **App única con write (confirmado por el fundador, 20-dic-2026):** la App única pide `contents: write` desde el install para abrir PRs de fix **solo con clic-confirmación humana**; sin auto-merge, sin push a `main` ni a la rama del autor. Se descarta para V1 el write opt-in separado estilo CheckVibe (segunda App/segunda autorización, +1–2 dev-semanas).

---

## 1. Problema y decisión

CheckVibe (`AutoFix` + `AI AutoFix`), Semgrep (`Autofix`), Snyk (`Agent Fix`), Aikido, Corgea y GitHub (`Agentic Autofix`) ya ofrecen "encontrar → botón → PR con el fix". Si Kobudo lanza solo comentario + `Apply suggestion` + copiar prompt (N0/N1), el desarrollador igual tiene que cambiar de ventana, pegar en un agente, revisar, commitear y pushear. Y si el Fix PR se limita a plantillas deterministas, cubre pocos casos y deja afuera los fixes contextuales/multi-línea, que es donde más fricción queda.

**Decisión:** el flujo central de V1 es **hallazgo → clic-confirmación → IA escribe el parche → verificación estática en copia aislada → PR draft → revisión y merge humanos → "Fix verificado"**. El escaneo, la precisión y el re-chequeo siguen siendo la base; el Fix PR con IA es el multiplicador de valor.

**Evidencia competitiva (20-dic-2026; detalle en `research/autofix-competidores-2026-12-20.md`):**
- Semgrep Autofix: IA genera el parche, el motor de Semgrep lo re-verifica y abre un PR draft; sin sandbox de ejecución documentado.
- Snyk Agent Fix (SAST): verificación con motor estático y reintentos; sin sandbox de ejecución; las campañas de dependencias sí usan sandbox hosteado con build/tests/rescan.
- CheckVibe: fix mecánico determinista + AI AutoFix (modelo escribe el parche en un sandbox aislado, la regla lo re-chequea y abre PR); write access opt-in separado.
- GitHub Agentic Autofix: PR abierto por el agente, validado con CodeQL; consume Actions minutes; el merge es humano.
- Aikido y Corgea: PR nuevo con fixes de IA; Aikido permite configurar auto-merge vía SCM (opt-in); ninguno hace merge silencioso por defecto.

| Tema | Antes (specs 00–05) | Ahora (Spec 06 v0.2, V1) |
|---|---|---|
| Permisos App | Sin `contents: write` en V1 | **App única** con `contents: write`, escritura limitada por código a ramas `kobudo/fix/...` al confirmar |
| Camino de escritura | App separada "Kobudo Autofix" opt-in (2.ª instalación) | Una sola instalación con write desde el install (confirmado 20-dic-2026); sin segunda App |
| Cuándo | Post-V1 (Gate 90 + expansión 2) | **V1**, día 1 |
| Motor del parche | N1 batch + N2 deterministas | **IA escribe el parche** + plantillas deterministas como fast path |
| Verificación | Sandbox con tests (N2 completo) | **Verificación estática** en copia aislada (sin ejecutar código del repo) + re-análisis contextual |
| Gate | Gate 90 / expansión 2 | Gate Fix PR V1 propio (§10), lectura a 14–30 días post-launch |

---

## 2. Objetivos y no-objetivos

**Objetivos**
1. Que un desarrollador pase de un hallazgo a un PR draft con fix en **≤ 2 clics** (enlace → confirmar) sin salir de GitHub/Kobudo ni copiar prompts.
2. **Cobertura amplia:** la IA genera parches para hallazgos sin plantilla, incluyendo cambios multi-línea y contextuales; las plantillas solo aceleran los fixes mecánicos.
3. Una sola instalación de GitHub App; cero configuración de reglas o categorías.
4. Abrir solo PRs con parche **verificado estáticamente**: el hallazgo objetivo no se reproduce y no aparecen hallazgos nuevos; para hallazgos contextuales, re-análisis con segunda pasada.
5. Mantener la confianza: nunca auto-merge, nunca push a `main` ni a la rama del autor, nunca escribir sin clic-confirmación, sin ejecutar código del repo, sin guardar código.
6. Cerrar el loop: 1 comentario + Check JSON actualizado con estado del Fix PR, generador (`template`/`llm`) y "Fix verificado" tras el merge/re-chequeo.
7. Medir el embudo completo y la calidad/costo de los parches de IA.

**No-objetivos**
- Auto-merge, aprobar PRs, pushear directo a la rama del autor o a `main`, o reescribir historia.
- Aplicar fixes al abrir el PR sin clic (el análisis nunca escribe).
- **Sandbox de ejecución, build o tests del repo en V1** (se ejecuta en una copia efímera aislada solo para aplicar el parche y re-correr reglas/validadores propios; nunca código del repo).
- Prometer "verificado contra tus tests" o "100% seguro".
- Agentes que iteran sobre CI fallida o resuelven conflictos (post-launch).
- Cubrir PRs desde forks, ramas protegidas que bloqueen escritura o parches que no pasen validación (fallback claro).
- Cambiar precios o planes base; solo se definen límites/cupos de uso del Fix PR con IA.

---

## 3. Arquitectura de permisos y confianza

**App única "Kobudo Security"** con permisos mínimos para el flujo completo:

| Permiso | Para qué | Límite de uso en código |
|---|---|---|
| `contents: write` | Crear rama `kobudo/fix/<pr>-<batch>`, commit y archivos del parche | Solo `refs/heads/kobudo/fix/...`; prohibido actualizar otras refs, `main` o la rama head del PR |
| `pull_requests: write` | Comentar en el PR y abrir el PR de fix (draft) | Abrir PR de fix y editar el comentario único; prohibido mergear, aprobar o cerrar PRs ajenos |
| `checks: write` | Publicar el Check autenticado | Solo Checks de Kobudo |
| `metadata: read` | Leer metadatos de repo/instalación | — |

- **Por qué una sola App (decisión confirmada, 20-dic-2026):** dos Apps = dos pantallas de instalación y dos consentimientos; contradice la fricción mínima estilo Railway. Costo: install con permiso de escritura; se compensa con pantalla previa clara y límites duros en código. El write opt-in estilo CheckVibe (read-only + autorización al primer Fix PR) se descarta para V1 por sumar +1–2 dev-semanas y una segunda autorización; se reevalúa solo si aparecen objeciones de organizaciones.
- **Regla de oro:** el análisis y los webhooks nunca escriben. Solo el endpoint de confirmación (POST autenticado, con sesión de usuario y autorización sobre el repo/PR) obtiene un token de instalación y ejecuta la escritura.
- **Segunda capa:** branch protection de `main`/rama base recomendada en el Trust Center; la App no intenta saltarla. La rama del PR original solo recibe cambios cuando una persona mergea el PR de fix.
- **Token:** se obtiene on-demand, no se persiste; logs de auditoría de cada ref/PR creado (sin código); kill switch global y por repo; rate limits.

---

## 4. Flujo

### 4.1 Happy path (PR del mismo repo)

1. El usuario instala Kobudo una vez (pantalla previa de permisos → GitHub → "Only select repositories").
2. Abre o actualiza un PR → análisis → **1 comentario** + Check autenticado. Los hallazgos elegibles muestran la acción primaria `Abrir PR de fix` (o `Abrir PR con los N fixes` si hay varios).
3. El usuario hace clic en el enlace del comentario o en el botón de la página del Check/dashboard de Kobudo.
4. **Página de confirmación** (POST, nunca GET): muestra repo, PR, hallazgos incluidos, generador (`IA` o `plantilla determinista`), archivos estimados, rama `kobudo/fix/<pr>-<batch>`, destino (rama head del PR original) y límites: `Crea un PR draft. No hace merge. No escribe en main ni en tu rama. Podés cerrarlo cuando quieras.` Botón `Crear PR con el fix`. Si no hay sesión, login con GitHub y vuelve a la confirmación.
5. Al confirmar, el backend valida: sesión + acceso al repo/PR, elegibilidad, límites por repo/plan, sin PR de fix abierto duplicado, presupuesto de IA disponible. Si algo falla → error claro + fallback (`Apply suggestion`/copiar/prompt).
6. **Genera el parche:**
   - **Fast path determinista:** si la regla tiene plantilla versionada, se usa directo (instantáneo, costo 0).
   - **Path IA:** si no hay plantilla, el modelo recibe el hallazgo estructurado + contexto acotado y devuelve un parche estructurado (ver §5).
7. **Verifica** en copia efímera aislada (§5): el hallazgo objetivo no se reproduce, no aparecen hallazgos nuevos y el diff cumple las políticas. Sin ejecutar código del repo. Si falla, reintenta 1 vez con el error; si sigue fallando, no hay PR.
8. Crea la rama `kobudo/fix/<pr>-<batch>` desde el head del PR original, commitea los archivos del parche y abre un **PR draft** contra la rama head del PR original (mismo repo), con cuerpo: hallazgo(s), generador (`Generado por IA · verificado por re-análisis` o `Fix determinista verificado`), verificación, límites, enlace al PR/comentario original y `Revisá y mergeá vos; Kobudo no hace merge automático`.
9. Actualiza el comentario único y el Check JSON del PR original: `Fix PR abierto: #46 (en revisión)` y enlace. No crea comentarios nuevos.
10. Cuando el autor mergea el PR de fix (o corrige el hallazgo por otra vía), el re-chequeo del PR original confirma que el hallazgo ya no se reproduce y lo marca **`Fix verificado`**; el Check JSON pasa a `status=resolved`, `verification.state=verified`, `fix_pr.status=merged`.

### 4.2 Variantes y casos borde

| Caso | Comportamiento V1 |
|---|---|
| PR desde fork | No se abre Fix PR (la rama head no vive en el repo base): fallback `Apply suggestion`/copiar fix/prompt. Se muestra el motivo. |
| Rama head protegida o regla de la org bloquea el PR | Error claro + fallback; no se fuerza nada. |
| El autor ya corrigió el hallazgo antes de confirmar | No se crea PR; se informa y se re-chequea. |
| Ya existe un PR de fix abierto para ese PR original | No se crea otro: se muestra el enlace y los hallazgos incluidos; los nuevos quedan con acciones individuales hasta que se cierre/mergee. |
| El parche de IA no aplica (head cambió), viola políticas o no verifica tras el reintento | No se abre PR; se muestra motivo y fallback (parche copiable/prompt para el agente). |
| Modelo no disponible / timeout / cupo de IA agotado | Fallback a plantilla si existe; si no, error honesto + copiar/prompt; no se abre PR a medias. |
| Hallazgo detectado por análisis contextual (IA) | El parche debe pasar re-análisis contextual (segunda pasada) + reglas; si no confirma, no hay Fix PR (solo parche/prompt copiable). |
| PR original cerrado/mergeado antes del merge del fix | El PR de fix se marca obsoleto y se cierra (o se indica que ya no aplica); no se reabre. |
| 3 PRs de fix cerrados sin merge en un repo | Se pausa Fix PR en ese repo (kill switch) y se vuelve a `Apply suggestion`/copiar/prompt. |
| >5 hallazgos elegibles | Batch de hasta 5 por severidad/confianza; el resto conserva acciones individuales. |
| Falla de GitHub API / rate limit / timeout | Reintento seguro (idempotente); si persiste, error accionable sin PR a medias. |

---

## 5. Generación y verificación del parche

### 5.1 Elegibilidad

- **Fast path determinista:** hallazgos de reglas con plantilla versionada (fixtures antes/después); se usa directo cuando existe (instantáneo, costo 0, máxima precisión).
- **Path IA:** hallazgos sin plantilla, con fix candidate y verificable. En V1 se priorizan:
  1. hallazgos de reglas deterministas sin plantilla (verificación fuerte: la regla se re-corre);
  2. hallazgos contextuales de alta confianza cuyo fix pueda verificarse por re-análisis (segunda pasada) + reglas.
- **No elegibles:** hallazgos dudosos o inconclusos, que requieren decisión de negocio, rotación de secretos/credenciales, cambios de arquitectura, o cuyo fix no pueda verificarse con las herramientas disponibles. Quedan con `Apply suggestion`/copiar/prompt.

### 5.2 Pipeline de IA (server-side)

1. **Contexto acotado:** campos estructurados del hallazgo (ID, regla, severidad, confianza, ubicación, evidencia, fix sugerido si existe) + código alrededor + archivos relacionados estrictamente necesarios (límite de archivos/bytes). El texto libre del PR se pasa como **dato delimitado**, nunca como instrucción.
2. **Generación:** el modelo devuelve cambios estructurados (archivos + reemplazos o diff unificado), no texto libre para interpretar. Se valida contra un esquema estricto.
3. **Políticas de diff (rechazo automático):** solo archivos permitidos (no `.github/workflows`, secretos/`.env`, lockfiles salvo fixes de dependencias soportados); sin dependencias nuevas; sin binarios; sin cambios fuera del alcance del hallazgo; tamaño máximo de archivos/líneas; sin credenciales ni datos exfiltrados; no tocar tests para "silenciar" el hallazgo.
4. **Copia efímera aislada:** aplicar el parche sobre una copia del head del PR, sin `.git` remoto, sin red, sin secretos, sin ejecutar código del repo. Es un **sandbox de parche**, no un sandbox de ejecución.
5. **Verificación estática obligatoria:** (a) el hallazgo objetivo ya no se reproduce; (b) no aparecen hallazgos nuevos en las reglas soportadas; (c) si el hallazgo vino del validador contextual, una segunda pasada de re-análisis confirma que el problema se resolvió; (d) el diff cumple las políticas de (3).
6. **Reintento único:** si falla, se reenvía el error al modelo (1 reintento). Si vuelve a fallar o el presupuesto no alcanza, no hay Fix PR; fallback.
7. **Trazabilidad:** guardar metadatos del fix (generador `template|llm`, versión de plantilla/modelo, `rules_version`, intentos, resultado de verificación, duración, tokens/costo estimado) sin guardar código del repo.

### 5.3 Límites de la verificación

- "Verificado" significa **verificado por re-análisis estático** (la regla/validador ya no reproduce el hallazgo), no una garantía de que el fix sea funcionalmente correcto. El PR siempre es draft y el merge es humano.
- **No se ejecutan tests/build del repo en V1.** Si el usuario quiere esa garantía, quedan `Copiar fix`/prompt para que su agente o CI lo corran; el sandbox de ejecución con tests queda en la expansión 2 (post-launch).
- Si la confianza del validador contextual es insuficiente o el segundo chequeo no coincide, el fix no se ofrece como Fix PR; se muestra como parche copiable.

---

## 6. UX y copy (ES; localizar a EN)

- **Tarjeta de fix (Spec 05), orden de acciones V1:** (1) `Abrir PR de fix` / `Abrir PR con los N fixes` (primaria si `fix_pr.eligible=true`); (2) `Apply suggestion` si es nativo; (3) `Arreglar con mi agente` / `Copiar instrucción para mi agente`; (4) `Copiar fix`. No mostrar acciones no disponibles.
- **Comentario:** `Abrir PR de fix` es un enlace a la página de Kobudo (GitHub no permite POST desde comentarios). No usar HTML/JS no soportado ni marcadores ocultos.
- **Página de confirmación:** título `Abrir PR de fix para acme/app #45`; bullets: `La IA escribe el fix y Kobudo lo verifica por re-análisis estático.` / `Crea un PR draft contra la rama de este PR; vos lo revisás y mergeás.` / `No ejecuta tu código ni tus tests. No escribe en main ni en tu rama. No hace merge.`; CTA `Crear PR con el fix`; secundario `Volver al PR`.
- **Progreso:** estados reales (`Generando el fix…`, `Verificando el fix…`, `Abriendo PR draft…`); `aria-live`; sin barras de progreso falsas.
- **Éxito:** `PR de fix abierto: #46 (draft). Generado por IA y verificado por re-análisis. Revisalo y mergealo vos; cuando se mergee, Kobudo verifica el fix.` + `Ver PR de fix`; el comentario del PR original muestra `Fix PR abierto: #46 (en revisión)`.
- **Etiquetas en el PR de fix:** `Generado por IA · verificado por re-análisis estático` o `Fix determinista verificado`. Sin prometer "100% seguro".
- **Estados:** `abierto` → `Fix PR abierto (draft)` → `Fix verificado` (solo tras re-chequeo); `pendiente de re-chequeo` si el re-chequeo falla; `descartado` con motivo según Spec 05.
- **Errores:** `Este PR viene de un fork; por ahora no podemos abrir un PR de fix. Podés aplicar la sugerencia o copiar el fix.` · `No pudimos verificar el fix automáticamente; no abrimos el PR. Probá con Copiar fix o tu agente.` · `Los permisos del repo no nos dejan crear la rama. El fix sigue disponible para copiar.` · `Ya hay un PR de fix abierto para este PR: #46.` · `El fix con IA no está disponible en este momento; te dejamos el parche para copiar.`
- **Evitar:** "aplicado", "resuelto automáticamente", "auto-fix seguro", "100% seguro", "corrimos tus tests", "merge automático".

---

## 7. Datos y Check JSON (extensión de Spec 05)

Añadir a cada hallazgo elegible y al resumen:

```json
{
  "fix_pr": {
    "eligible": true,
    "status": "available",
    "url": null,
    "branch": "kobudo/fix/45-a1b2c3",
    "base_branch": "feature/auth",
    "generator": "llm",
    "generator_version": "patch-v1",
    "verification": {
      "state": "verified",
      "method": "rules+contextual_recheck",
      "rules_version": "2027.02",
      "attempts": 1
    },
    "opened_at": null
  }
}
```

- `fix_pr.status`: `none` | `available` | `open` | `merged` | `closed` | `stale`.
- `fix_pr.generator`: `template` | `llm`.
- `verification.state`: `verified` antes de ofrecer; `verification.method`: `rules` | `rules+contextual_recheck`. El PR nunca se abre con estado distinto.
- `finding_id` estable entre pushes; `batch_id` del Fix PR para correlación; sin HTML oculto; texto del PR como dato.

---

## 8. Requisitos funcionales

- **RF-01 — App única con permisos de escritura:** `contents: write`, `pull_requests: write`, `checks: write`, `metadata: read`; pantalla previa y Trust Center con el texto exacto de qué escribe, cuándo y qué nunca hace.
- **RF-02 — Acción Fix PR en la tarjeta:** `Abrir PR de fix` / `Abrir PR con los N fixes` solo si `fix_pr.eligible=true`; el enlace del comentario abre la página de confirmación; nunca se escribe por GET.
- **RF-03 — Confirmación autenticada:** requiere sesión GitHub y autorización del usuario sobre el repo/PR; token/CSRF de un solo uso; botón POST idempotente; si el usuario no tiene permiso de escritura en el repo, se explica y se ofrece pedir admin/fallback.
- **RF-04 — Elegibilidad y generación:** fast path determinista cuando exista plantilla; path IA para el resto de hallazgos verificables; IA con contexto acotado y salida estructurada; sin ejecución de código del repo.
- **RF-05 — Verificación obligatoria:** copia efímera aislada; target resuelto; sin hallazgos nuevos; para hallazgos contextuales, segunda pasada de re-análisis; políticas de diff aplicadas; 1 reintento máximo; si falla, no hay PR.
- **RF-06 — Creación de rama/PR:** rama `kobudo/fix/<pr_number>-<batch_id>` desde el head del PR original; **PR draft** contra la rama head del PR original en el mismo repo; cuerpo con hallazgo, generador, verificación, enlace y límites; nunca push a `main` ni a la rama del autor; nunca force-push; sin merge/aprobación.
- **RF-07 — Forks, ramas protegidas y conflictos:** fallback explícito sin PR; matriz de errores cubierta; no dejar ramas huérfanas (limpiar rama si el PR no llegó a crearse).
- **RF-08 — Idempotencia y dedupe:** 1 PR de fix abierto por PR original; dedupe por `finding_id` + hash del parche; si el PR original o el fix se cierran/mergean, actualizar/cerrar el otro; no crear otro hasta que se cierre el vigente.
- **RF-09 — Batch y límites:** máximo 5 hallazgos por Fix PR; máximo 1 PR de fix abierto por PR original; tope por repo/mes y cupo de IA por plan (propuesta V1: 10 Fix PRs/mes/repo; IA contada en cupo de validaciones o cupo propio, a definir); rate limits por instalación.
- **RF-10 — Estados y re-chequeo:** actualizar el mismo comentario y Check JSON; `Fix verificado` solo tras re-chequeo exitoso; no reabrir resueltos; el PR de fix mergeado dispara el re-chequeo del PR original (o se fuerza por API si el webhook no llega).
- **RF-11 — Fallbacks:** `Apply suggestion`, copiar fix, `Copiar instrucción para mi agente`; siempre disponibles cuando algo no aplica o la IA falla.
- **RF-12 — Seguridad de escritura:** lista blanca de refs `refs/heads/kobudo/fix/`; prohibido llamar a merge, approve, updateRef de otras ramas o cambiar branch protection; auditoría de cada escritura; kill switch global/por repo y del path IA; token on-demand.
- **RF-13 — Seguridad de IA:** defensa de prompt injection (texto del PR como dato delimitado, instrucciones del sistema inmutables, salida estructurada validada); políticas de diff; sin secretos en el sandbox; minimizar contexto enviado al modelo; proveedor con retención/entrenamiento acordados (no entrenar con código del cliente); kill switch del path IA.
- **RF-14 — Analítica:** eventos de §10 sin código, diffs, prompts ni PII; no renombrar eventos del embudo.
- **RF-15 — Accesibilidad, i18n y rendimiento:** teclado, foco visible, `aria-live`, contraste AA, ES/EN; la confirmación carga sin llamadas lentas a GitHub; progreso real durante la generación.
- **RF-16 — Flags y rollback:** flags `fix_pr`, `fix_pr_llm` (global y por repo); apagar el path IA deja plantillas + `Apply suggestion` + copiar + prompt funcionando.

---

## 9. Seguridad, privacidad y límites

- **Autorización:** cada escritura valida sesión + permiso del usuario en el repo + que el `finding_id` pertenezca al PR/instalación; no confiar en IDs de la URL.
- **CSRF/abuso:** página de confirmación con token firmado de un solo uso, TTL corto, POST; rate limit por usuario/repo; bloqueo de automatización/crawlers; no open redirects.
- **Alcance de escritura:** solo `kobudo/fix/...`; los commits se crean con la API de Git Data sobre esa ref; nunca checkout/push local a ramas del repo; sin secretos en logs.
- **Prompt injection:** el texto del PR, títulos, descripciones, comentarios y nombres de archivo son datos no confiables; se escapan/delimitan; el modelo no puede definir archivos fuera de la lista permitida, dependencias, workflows ni comandos; la salida se valida por esquema y por el verificador. Test de inyección obligatorio antes de habilitar `fix_pr_llm` (mismo estándar E-Fix: fallo >5% → apagar path IA y dejar plantillas/prompt).
- **Datos:** copia efímera sin red, sin secretos del repo, se borra al terminar; no se guarda código; solo metadatos (branch, PR URL, verification state, generator, timestamps, tokens/costo estimado, auditoría). El contexto enviado al modelo es el mínimo necesario; el texto del PR no se envía si no es imprescindible.
- **Permisos y confianza:** Trust Center actualizado con el permiso de escritura, el uso de IA en el parche y sus límites; explicar que se puede desinstalar/revocar y que los PRs de fix son draft, revisables y cerrables.
- **No auto-merge:** ninguna llamada a merge/auto-merge/approve; si el usuario pide merge, redirigir a GitHub.

---

## 10. Instrumentación, KPIs, gate y kill criteria

**Eventos nuevos (sin código/diffs/PII):**
- `fix_pr_offered` (`findings_count`, `surface=comment|check_page|dashboard`)
- `fix_pr_confirm_viewed` (`findings_count`, `source`)
- `fix_pr_create_clicked` (`findings_count`)
- `fix_pr_generation_started` (`generator=template|llm`, `findings_count`)
- `fix_pr_generated` (`generator`, `latency_ms`, `tokens_in?`, `tokens_out?`, `attempts`, `files_changed`)
- `fix_pr_created` (`generator`, `findings_count`, `time_to_create_ms`)
- `fix_pr_creation_failed` (`reason=forks|branch_protection|patch_conflict|verification_failed|policy_rejected|model_timeout|model_unavailable|quota_exceeded|permission|duplicate|other`)
- `fix_pr_verification_failed` (`reason`, `generator`, `attempts`)
- `fix_pr_merged` (`generator`, `time_to_merge_seconds`, `files_changed`)
- `fix_pr_closed` (`generator`, `reason=author_closed|obsolete|stale|bad_fix|other`)
- `fix_verified` (`via=fix_pr|manual|agent|unknown`, `time_to_fix_seconds`, `batch_id?`)
- `fix_pr_fallback_shown` (`reason`)

**Embudo:** `fix_pr_offered` → `fix_pr_confirm_viewed` → `fix_pr_created` → `fix_pr_merged` → `fix_verified`.

**KPIs V1**
- **Primario:** merge rate de PRs de fix ≥ 40–50% en ≤ 7 días; `fix_rate_7d` de hallazgos elegibles ≥ +5 pp vs `Apply suggestion`/copiar/prompt; errores de creación ≤ 2%.
- **Secundario:** % de hallazgos elegibles con Fix PR abierto ≥ 40%; adopción ≥ 30% de los fixes elegibles; cobertura de fixes con IA (% de PRs de fix generados por IA vs plantilla); tiempo mediano a `Fix verificado`; % de parches de IA que pasan verificación al primer intento; % de PRs de fix cerrados sin merge; latencia mediana y costo por fix con IA.
- **Guardrails:** 0 falsos "Fix verificado"; 0 escrituras fuera de `kobudo/fix/...`; 0 incidentes de prompt injection/escape de políticas; un solo comentario por PR; FP < 2%; feedback positivo ≥ 70%; sin aumento de quejas/feedback negativo; costo por fix con IA dentro del umbral de unit economics; soporte no > 1,5× promedio.

**Gate Fix PR (V1; leer a 14–30 días post-launch):** se mantiene si cumple los primarios, el costo por fix con IA está dentro del umbral y no dispara guardrails. **Kill/pausa (flags `fix_pr` / `fix_pr_llm`):** merge rate < 30% en los primeros 20 PRs de fix; 3 PRs de fix cerrados sin merge en fila en un repo; cualquier incidente de permisos/escritura o escritura fuera de `kobudo/fix/...`; cualquier falso "Fix Verificado"; inyección/escape de políticas; costo por fix fuera de umbral; feedback negativo +2 pp. Al pausar `fix_pr_llm`, quedan plantillas (si existen) + `Apply suggestion` + copiar fix + prompt de agente.

---

## 11. Esfuerzo, secuencia y recortes de alcance

| Bloque | Estimación | Notas |
|---|---|---|
| Pipeline IA: contexto acotado, prompt, diff estructurado, defensas de inyección, reintento | 5–8 dev-days | Sin sandbox de ejecución; el modelo no corre código |
| Copia efímera + verificador estático/contextual (target, sin hallazgos nuevos, políticas de diff) | 3–5 dev-days | Reutiliza motor de reglas y validador contextual |
| Camino de escritura GitHub (rama, commit, PR draft contra rama head, forks, branch protection, dedupe, limpieza) | 5–7 dev-days | Authz de usuario, tokens on-demand, auditoría |
| Fast path determinista para reglas mecánicas (plantillas + fixtures) | 2–4 dev-days | Recomendado; si no hay tiempo, el path IA cubre |
| UX: confirmación, progreso IA, estados, etiquetas, tarjeta, comentario único, Check JSON, eventos, cuotas/costos | 4–6 dev-days | Reutiliza Spec 05 |
| QA/seguridad/evals: PRs sembrados (aceptación, regresiones, falso verificado), inyección, staging con org real | 3–5 dev-days | Obligatorio antes de habilitar IA en producción |
| **Total Fix PR V1 IA-first** | **22–35 dev-days (≈4,5–7 dev-semanas) + 2–3 diseño/QA** | Estimación revisada sin sandbox de ejecución; no hay código de producto en este directorio |

**Recortes propuestos para que entre en V1 (a confirmar):**
- Pasan a post-launch: N1 "Arreglar todo con mi agente" (Spec 01), sandbox de ejecución con tests/build y agente que corrige CI (expansión 2), Spec 02 wizard extendido (queda onboarding mínimo con repo sugerido + auto-escaneo de hasta 3 PRs recientes), Spec 03 loop gratis (M1/M2) y Spec 04 deep-link/preselección + pantalla de admin pendiente.
- Queda en V1: E-Fix básico (Check JSON + `Copiar instrucción para mi agente`) y la skill estática de ciclo completo `use-kobudo` (Spec 07) como fallback y para usuarios de agentes; tarjeta de fix + "Fix verificado" (Spec 05); Fix PR IA-first (esta spec); trial, Indie, checkout y escáner actuales.
- **Realidad de calendario:** del Día 0 (4-ene-2027) al go/no-go (5-feb-2027) hay ~23–25 días hábiles. Fix PR IA-first consume 22–35 dev-days. Con 1 dev y el resto de V1 sin construir, no entra sin recortar más o mover la fecha; con 2 devs o V1 ya avanzado, sí. Decidir con el estado real de código antes del 4-ene.

---

## 12. Criterios de aceptación

- [ ] La App única pide exactamente `contents: write`, `pull_requests: write`, `checks: write`, `metadata: read`; la pantalla previa y el Trust Center explican que solo escribe con clic-confirmación, solo en `kobudo/fix/...`, que el parche puede ser generado por IA y verificado estáticamente, y que nunca hace merge ni pushea a `main` o a la rama del autor.
- [ ] En un PR del mismo repo con un hallazgo elegible sin plantilla, `Abrir PR de fix` aparece como acción primaria; el enlace del comentario nunca crea nada por GET.
- [ ] Confirmar con sesión autorizada genera el parche con IA (o plantilla si aplica), lo verifica en copia aislada y abre un **PR draft** desde `kobudo/fix/<pr>-<batch>` contra la rama head del PR original, con etiqueta de generador y verificación; el comentario único y el Check JSON muestran `Fix PR abierto`.
- [ ] El path IA rechaza parches que tocan archivos prohibidos (workflows, secretos, dependencias no permitidas), exceden tamaño o no pasan verificación; reintenta 1 vez y, si falla, no abre PR y muestra fallback.
- [ ] Un hallazgo contextual cuyo parche no confirma en la segunda pasada de re-análisis no se ofrece como Fix PR.
- [ ] Un PR desde fork, rama protegida, parche que no aplica o verificación fallida no crea PR y muestra fallback claro; no quedan ramas huérfanas.
- [ ] Un segundo clic con un PR de fix ya abierto no crea otro; devuelve el enlace del existente.
- [ ] Al mergear el PR de fix, el re-chequeo del PR original marca `Fix verificado` y el Check JSON queda `resolved`/`verified`/`merged`; 0 falsos "Fix verificado" en la suite de pruebas.
- [ ] Matriz de seguridad probada: sin sesión, sin permiso sobre el repo, token vencido/reusado, CSRF, rate limit, intento de escribir fuera de `kobudo/fix/...`, intento de prompt injection desde el PR; todo rechazado y auditado.
- [ ] No existe ninguna llamada a merge, auto-merge, approve ni push a `refs/heads/main` o a la rama head del PR; hay tests que lo verifican.
- [ ] No se ejecuta código del repo ni tests/build en V1; no hay sandbox de ejecución en el camino crítico.
- [ ] Límites funcionando: máx. 5 hallazgos por Fix PR, 1 PR de fix abierto por PR original, cupo de IA por plan, rate limits; kill switch global, por repo y del path IA.
- [ ] Apagar `fix_pr_llm` deja funcionando plantillas (si existen), comentario, `Apply suggestion`, copiar fix y prompt de agente.
- [ ] Evals de IA pasan el umbral acordado (aceptación/merge, regresiones, falso verificado, inyección); costo por fix y latencia medidos y dentro de límite.
- [ ] Copy ES/EN, accesibilidad (teclado, foco, `aria-live`, contraste AA) y mobile revisados; staging probado con cuenta personal y organización real.

---

## 13. Preguntas abiertas

1. **Capacidad:** ¿cuánto de V1 está ya construido y cuántos devs trabajan entre el 4-ene y el 5-feb? Define si el 9-feb aguanta con Fix PR IA-first y los recortes de §11, o si hay que ajustar fecha/alcance.
2. **Alcance de la IA en el parche:** ¿desde el día 1 para todos los hallazgos verificables (reglas deterministas sin plantilla + contextuales de alta confianza) o solo para hallazgos de reglas deterministas sin plantilla en la primera semana, y contextuales al estabilizar las evals?
3. **Proveedor/modelo y datos:** definir proveedor con retención cero / sin entrenamiento con datos del cliente; presupuesto máximo por fix y por mes.
4. **Cupo por plan:** ¿los Fix PR con IA se cuentan como validaciones del plan (Indie 5/mes, Pro 30, Team 150, Repo 30/repo) o como cupo aparte de "AI fixes" sin cambiar precios base?
5. **Destino del PR de fix:** PR draft contra la rama head del PR original en el mismo repo (recomendado; sin push directo); forks y ramas protegidas caen a fallback. ¿OK?
6. **Recortes:** confirmado (20-dic-2026): N1 batch, Spec 02, Spec 03 y Spec 04 pasan a post-MVP (expansiones de fricción cero en el PRD §8); en V1 quedan Fix PR IA-first + tarjeta de fix/"Fix verificado".
