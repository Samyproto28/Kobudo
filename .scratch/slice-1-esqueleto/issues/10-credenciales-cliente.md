# 10: Regla determinista de credenciales privilegiadas expuestas en cliente (`client-exposed-privileged-credential`)

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** La regla determinista `client-exposed-privileged-credential` en `packages/rules` puro e isomorfo, con su descriptor canónico, documentación en el catálogo de reglas y cobertura de los Seams 1 y 2. Detecta `service_role`, credenciales privilegiadas y connection strings en declaraciones de entorno público versionadas que lleguen en el diff (`.env.example`/similares) y en código de navegador/cliente agregado en archivos soportados, reutilizando el manejo JS/TS existente y los tokenizers Python (08) y PHP (09). No depende del parser SQL ni de contexto cross-file, y nunca lee el `.env` local del checkout ni copia valores de secretos.

**Blocked by:** 08, 09.

**Status:** ready-for-agent

**Test/seam:** Seam 1 — motor determinista en `packages/rules` (regla de credenciales) y cobertura del Seam 2 para snapshot, re-chequeo y privacidad de PR con credenciales cliente; no agrega seams nuevos.

- [ ] `RuleId` incluye `client-exposed-privileged-credential`; `analyzeDiff` conserva su firma, dedupe, orden y `occurrence`, y despacha archivos de código cliente soportados (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py`, `.php`) más declaraciones de entorno público versionadas que lleguen en el diff (`.env.example`/similares), siempre sobre líneas agregadas del diff y sin abrir archivos locales ni leer filesystem/env.
- [ ] Detecta `service_role`, credenciales privilegiadas y connection strings (`postgres://`, `postgresql://`, claves de servicio) en variables públicas `NEXT_PUBLIC_*`/`VITE_*` de declaraciones de entorno público versionadas y en código cliente/navegador agregado en archivos soportados; los tokenizers permiten ignorar comentarios y strings no relacionados con la exposición.
- [ ] Negativos explícitos: `NEXT_PUBLIC_SUPABASE_URL`/anon key; `SUPABASE_SERVICE_ROLE_KEY`/`DATABASE_URL` solo server-side; comentarios; strings que no exponen credenciales; líneas eliminadas/contexto; extensiones no soportadas; archivos fuera del diff.
- [ ] El descriptor canónico (p. ej. `client:env:service-role`) nunca incluye el valor del secreto, la connection string, identificadores crudos ni código; explicación, impacto y comentario tampoco exponen el valor. Todo fixture usa valores sintéticos no reales.
- [ ] Se actualiza `docs/rules-catalog.md` con la sección de la regla (ID, lenguaje/input, severidad orientativa `high`, patrón/descriptor canónico, evidencia estática, explicación, impacto y casos positivos/negativos).
- [ ] Seam 1: tests unitarios y fixtures sintéticos positivos/negativos por tipo de archivo (JS/TS, Python, PHP, `.env.example`/similares), golden/approval deterministas, property/fuzz con `DiffInput` arbitrario (incluidos valores sintéticos tipo secreto/URL) que nunca lanza, es determinista y garantiza que ningún descriptor contiene valores de secreto ni connection strings; corrida browser-like/ESM sin Node/red/fs/env/reloj/random y regresiones JS/TS, Python y PHP verdes.
- [ ] Seam 2: snapshot de PR con credenciales privilegiadas en cliente/entorno público positivo (un Comentario único con el Hallazgo esperado y Check `neutral`, sin eco del valor) y negativo server-side/anon (sin Hallazgos y Check `success`); un push correctivo resuelve el Hallazgo con el mismo comentario/ID, sin duplicar ni reabrir; la base, logs, analítica, comentario y evidencia no contienen el secreto ni la connection string (el Hallazgo persistido guarda solo huella HMAC y metadatos).
- [ ] Sin dependencia del parser SQL ni del normalizador; sin cambios de esquema, tablas, puertos, jobs, dependencias de runtime ni conexiones a BD/red.
