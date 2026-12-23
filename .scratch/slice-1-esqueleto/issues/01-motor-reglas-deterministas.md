# 01: Motor de Reglas deterministas puro e isomorfo

**Contexto:** `.scratch/slice-1-esqueleto/architecture.md` (contrato de diseño) y `.scratch/slice-1-esqueleto/spec.md` (alcance). Leer también `GLOSSARY.md` y los ADRs referidos por la arquitectura.

**What to build:** El monorepo pnpm con TypeScript estricto y el paquete `packages/rules` puro e isomorfo: contrato `analyzeDiff`, las 3 Reglas deterministas de alta señal para TypeScript/JavaScript (`js-dynamic-code-execution`, `js-command-injection`, `js-unsafe-html-sink`), orden y `occurrence` estables, y la suite del Seam 1. Sin HMAC, sin persistencia, sin red y sin código del servidor.

**Blocked by:** None (can start immediately).

**Status:** resolved

**Test/seam:** Seam 1 — Motor determinista en `packages/rules` (architecture.md §5).

- [x] El workspace pnpm y TypeScript estricto compilan y corren tests del paquete puro; no se agregan apps ni paquetes de servidor todavía.
- [x] `analyzeDiff` recibe `DiffInput` normalizado y devuelve `RuleFinding[]` determinista, deduplicado y ordenado por archivo, línea, regla y `occurrence`.
- [x] Se implementan las 3 reglas con sus IDs y severidad, cubriendo solo líneas agregadas de `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` y `.cjs`; líneas eliminadas y extensiones no soportadas no generan Hallazgos.
- [x] El patrón emitido es un descriptor canónico en memoria (`pattern.normalized` + `occurrence`), sin fuente cruda, línea ni head SHA; el paquete no calcula HMAC.
- [x] `packages/rules` no importa ni usa APIs de Node, red, filesystem, env, reloj, aleatoriedad ni código de servidor; el Seam 1 verifica una corrida en entorno browser-like/ESM.
- [x] Los tests del Seam 1 cubren positivos y negativos de las 3 reglas, extensiones no soportadas, líneas eliminadas vs. agregadas, dedupe, orden determinista y estabilidad de `occurrence`.

## Comments

- **2026-12-23** — Resuelto en `slice-1-esqueleto` (merge `73a2f0e`, feature `314bcfe`; ajustes de code review en `169347a`). Monorepo pnpm con TypeScript estricto y paquete puro `packages/rules`: `analyzeDiff`, normalización de `DiffInput` y las tres Reglas deterministas (`js-dynamic-code-execution`, `js-command-injection`, `js-unsafe-html-sink`) con dedupe, orden y `occurrence` estables; el descriptor canónico queda en memoria sin HMAC ni APIs de Node. Evidencia: Seam 1 en `packages/rules/test` (18 tests, incluida la corrida browser-like/ESM en `isomorphism.test.ts`), `pnpm typecheck`, `pnpm build`, `pnpm smoke` PASS (migraciones desde PGlite limpio, health 200, poll del worker); worker 60 tests sin regresiones. Revisión de código en dos ejes completada y correcciones mergeadas en `169347a`.
