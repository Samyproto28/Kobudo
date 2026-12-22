# 01: Motor de Reglas deterministas puro e isomorfo

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El monorepo pnpm con TypeScript estricto y el paquete `packages/rules` puro e isomorfo: contrato `analyzeDiff`, las 3 Reglas deterministas de alta señal para TypeScript/JavaScript (`js-dynamic-code-execution`, `js-command-injection`, `js-unsafe-html-sink`), orden y `occurrence` estables, y la suite del Seam 1. Sin HMAC, sin persistencia, sin red y sin código del servidor.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

**Test/seam:** Seam 1 — Motor determinista en `packages/rules` (architecture.md §5).

- [ ] El workspace pnpm y TypeScript estricto compilan y corren tests del paquete puro; no se agregan apps ni paquetes de servidor todavía.
- [ ] `analyzeDiff` recibe `DiffInput` normalizado y devuelve `RuleFinding[]` determinista, deduplicado y ordenado por archivo, línea, regla y `occurrence`.
- [ ] Se implementan las 3 reglas con sus IDs y severidad, cubriendo solo líneas agregadas de `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` y `.cjs`; líneas eliminadas y extensiones no soportadas no generan Hallazgos.
- [ ] El patrón emitido es un descriptor canónico en memoria (`pattern.normalized` + `occurrence`), sin fuente cruda, línea ni head SHA; el paquete no calcula HMAC.
- [ ] `packages/rules` no importa ni usa APIs de Node, red, filesystem, env, reloj, aleatoriedad ni código de servidor; el Seam 1 verifica una corrida en entorno browser-like/ESM.
- [ ] Los tests del Seam 1 cubren positivos y negativos de las 3 reglas, extensiones no soportadas, líneas eliminadas vs. agregadas, dedupe, orden determinista y estabilidad de `occurrence`.
