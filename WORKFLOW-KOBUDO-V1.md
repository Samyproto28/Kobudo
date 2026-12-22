# Workflow completo — Kobudo Security V1

**Documento operativo único del sprint**
**Versión:** 1.0 — 21-dic-2026
**Workspace:** raíz del repo. Si construís en WSL, copiá esta carpeta a `~/kobudo` antes del Paso 0 (ver §6).
**Alcance:** toda la V1 definida en `PRD-Kobudo-Security.md`. Sin expansiones.
**Meta agresiva:** V1 feature-complete en staging/privado el **15-ene-2027**.
**Fecha de lanzamiento público:** **9-feb-2027** (plan del PRD; go/no-go 5-feb-2027).

> Este archivo manda sobre cualquier resumen de chat. Si algo no está acá, no se hace.
> Si el PRD y otro documento se contradicen en alcance, manda el PRD.
> Si una decisión no está tomada, se usa el default de la sección 10 y se registra en un ADR.

---

## Índice

1. [Cómo usar este documento](#1-cómo-usar-este-documento)
2. [Alcance, fechas y expectativa realista](#2-alcance-fechas-y-expectativa-realista)
3. [Conceptos, roles y comandos](#3-conceptos-roles-y-comandos)
4. [Reglas no negociables](#4-reglas-no-negociables)
5. [Archivos y dónde queda guardado todo](#5-archivos-y-dónde-queda-guardado-todo)
6. [Preparación única — hoy 21-dic-2026](#6-preparación-única--hoy-21-dic-2026)
7. [El ciclo estándar de una slice](#7-el-ciclo-estándar-de-una-slice)
8. [Las slices en detalle](#8-las-slices-en-detalle)
9. [Calendario completo](#9-calendario-completo)
10. [Decisiones que el grill debe cerrar y defaults](#10-decisiones-que-el-grill-debe-cerrar-y-defaults)
11. [Gates y criterios de aceptación de la V1](#11-gates-y-criterios-de-aceptación-de-la-v1)
12. [Rutina diaria, git y manejo de bloqueos](#12-rutina-diaria-git-y-manejo-de-bloqueos)
13. [Prohibiciones y errores comunes](#13-prohibiciones-y-errores-comunes)
14. [Apéndice A — Plantillas de prompts](#14-apéndice-a--plantillas-de-prompts)
15. [Apéndice B — Checklist de la V1 completa](#15-apéndice-b--checklist-de-la-v1-completa)
16. [Apéndice C — Chuleta de comandos](#16-apéndice-c--chuleta-de-comandos)

---

## 1. Cómo usar este documento

1. Leé las secciones 2, 3, 4 y 5 una vez, completas.
2. Ejecutá la sección 6 en orden. Ahí está el primer prompt y todo lo que pasa hoy.
3. Para cada slice, abrí la sección 8 en la subsección correspondiente y seguí los pasos tal cual.
4. Antes de dar un gate, usá la checklist de la sección 11.
5. Si algo falla, usá la sección 12. Si aparece una tentación de agregar algo, revisá la sección 13.
6. Las plantillas de prompts están también en el apéndice A; los prompts exactos están en cada paso.
7. En un chat nuevo no hay memoria de los anteriores: el estado se lee de los archivos (`WORKFLOW-KOBUDO-V1.md`, `.scratch/SPRINT.md`, spec/arquitectura/tickets). Pegá el prompt exacto de la sección que toca o pedí: “Leé WORKFLOW-KOBUDO-V1.md §X y ejecutá el paso Y”. Para dudas de skills, invocá `@ask-matt` o `@pstack-poteto-help`; para el qué y el cuándo, manda este archivo.

**Tu rol:** dueño de obra. No escribís código. Decidís, configurás cuentas, aprobás planos, probás como usuario, mirás evidencia y das los gates.
**Rol de los agentes:** escriben código, tests, revisan y ejecutan. No deciden producto por vos ni declaran terminado sin evidencia.

---

## 2. Alcance, fechas y expectativa realista

### 2.1 Qué es la V1

La V1 es **completa** según `PRD-Kobudo-Security.md` §7 y §8. Incluye:

- GitHub como única integración; App única con `contents: write`, `pull_requests: write`, `checks: write` y `metadata: read` según `06-fix-pr-v1.md`; escritura limitada por código a ramas `kobudo/fix/...` y solo tras confirmación humana.
- Análisis automático de PRs con cobertura acotada a lenguajes y clases priorizados; reglas deterministas + análisis contextual; validación selectiva cuando sea viable.
- Hallazgos explicables con evidencia y severidad orientativa, agrupados en **un solo comentario por PR**; tarjeta de fix; Fix PR en 1 clic con IA (plantillas deterministas como fast path); verificación estática en copia efímera aislada; PR draft; merge humano.
- Presupuesto de comentarios y ciclo de vida: re-chequeo en cada push, resolución de lo corregido, sin repetir ni reabrir, sin comentar código ya sanitizado fuera del diff.
- Feedback en el PR: “Esto no es un problema” con motivo y “Explicame más simple”; ajusta comentarios futuros del repo/patrón y alimenta medición de precisión sin exponer código.
- Onboarding self-serve mínimo: pantalla de permisos antes de instalar, repo sugerido, escaneo acotado de hasta 3 PRs recientes sin comentar históricos, primer hallazgo en la misma sesión, checklist de activación visible.
- Trust Center básico: permisos, qué se lee y qué se escribe, retención, DPA, subencargados, cobertura actual, límites del revisor, sin ejecución de código del repo, sin guardar código, contenido del PR como dato y no como instrucción.
- Escáner público `/scan` y `/scan/local`, reporte enmascarado con `noindex` y TTL, estados honestos, CTA; escaneo autenticado de URL privada queda en Later.
- Compra self-serve: Indie, Pro, Team y Repo; precios públicos; anual con 2 meses de descuento; sin mínimo de asientos; trial de 14 días sin tarjeta; Checkout y portal; cupos visibles; upgrades en contexto; resumen de valor al finalizar el trial.
- Free OSS/público en beta cerrada con allowlist y badge; event credits topados; sin free privado permanente.
- Página de evidencia por cliente en formato concierge para 5 design partners (manual, no productizada).
- 6 páginas de decisión antes del lanzamiento (2 recetas + 4 comparativas), `llms.txt` como higiene, listings (GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo, SaaSHub), analítica del embudo y atribución.

### 2.2 Fuera de alcance (no hacer en este sprint)

- Toda expansión numerada del PRD §8 (expansiones 1–10).
- Specs 02, 03, 04 (wizard sin preguntas, loop gratis completo, instalación en un salto), 08 y 09 (botón en Checks, `/kobudo fix`).
- Spec 07, kit agent-native estático (`AGENTS.md`, `install.md`, `use-kobudo`, `/for-agents`, Check JSON de agente, botón “Copiar instrucción para mi agente”) y E-Fix.
- Trust Center completo con métricas públicas de precisión, VDP, plan de respuesta a incidentes; Founding Benchmark.
- Launch Pack, Plan Agencia, facturación vía GitHub Marketplace (el listing gratuito sí es V1), multi-proveedor Git, sandbox de ejecución, tests/build del repo en Fix PR, auto-merge, escaneo autenticado de URL privada, wizard extendido con demo, deep-link con repo preseleccionado y pantalla completa de admin pendiente (Spec 04).
- Cobertura amplia multi-lenguaje, pSEO masivo, paid ads, outbound, ABM, programas de partners/creadores.
- Cualquier feature que no esté en el PRD V1 o en este documento.

### 2.3 Fechas y gates

| Fecha | Hito |
|---|---|
| **Hoy, lun 21-dic-2026** | Repo git, decisiones (grill), planning Slice 1, wizard de cuentas base |
| **22–24 dic** | Slice 1 construida y verificada en staging |
| **25–27 dic** | Slice 2 construida y verificada |
| **28–31 dic** | Slice 3 construida y verificada (fast path + write path) |
| **1–4 ene 2027** | Slice 4 construida y verificada (IA + verificación estática) |
| **5–6 ene** | Slice 5a (onboarding + confianza) |
| **6–8 ene** | Slice 5b (cobro + trial). **Gate intermedio: 8-ene** |
| **9–11 ene** | Slice 6 (escáner) |
| **9–13 ene** | Slice 7 (lanzamiento V1); contenido puede arrancar el 9 en worktree aparte |
| **14–15 ene** | Endurecimiento y cierre. **Gate 15-ene: V1 feature-complete en staging/privado** |
| **16 ene–3 feb** | Colchón, pilotos, corrección de FP, free OSS beta, evidencia, métricas. **Gate 30: 3-feb** |
| **5-feb** | **Go/no-go** |
| **9-feb** | **Lanzamiento público** |

### 2.4 Expectativa realista de tiempo

No es una promesa; es un cálculo para que no te mientas a vos misma:

- Disponible del 21-dic al 15-ene: 26 días × 9–10 h = **234–260 h** ≈ 29–32 jornadas de 8 h.
- Estimación de la V1 completa (ver detalle en el chat de planificación, resumido acá):

| Bloque | Días-persona (8 h) |
|---|---:|
| Base: App única, motor determinista, análisis contextual, validación selectiva, comentario único, Check, re-chequeo, feedback, deploy | 12–18 |
| Fix PR IA-first + tarjeta de fix + “Fix verificado” | 25–40 |
| Onboarding mínimo, permisos, Trust Center básico | 5–8 |
| Cobro: trial sin tarjeta, 4 planes, Checkout, portal, cupos, upgrades, resumen | 6–10 |
| Escáner `/scan` + `/scan/local` + reporte enmascarado | 5–8 |
| GTM V1: 6 páginas, AEO/listings, free OSS beta, event credits, evidencia concierge | 4–8 |
| QA, seguridad, evals, corpus de PRs sembrados, deploy | 6–10 |
| **Total** | **63–102 días-persona (504–816 h)** |

- Con aceleración de agentes de 1,5–2x, el total baja a ~252–544 h: **26–57 días tuyos**. El centro cae entre fin de enero y principios de febrero.
- **El 15-ene es el extremo optimista**: estimación baja + aceleración ≥2x sostenida en todo el ciclo + cero bloqueos. Es una apuesta de baja probabilidad, no una certeza. El calendario de la sección 9 está diseñado para pelear por el 15-ene; el **9-feb** del PRD es la fecha realista para producción abierta.
- Si el 15-ene no está todo verde, **no se recorta la V1 en silencio ni se lanza inseguro**: se usa el colchón hasta el 5-feb/9-feb.

---

## 3. Conceptos, roles y comandos

### 3.1 Vocabulario mínimo

| Palabra | Significado |
|---|---|
| **Slice** | Rebanada vertical: una función completa que se puede ver funcionando de punta a punta. No es una capa técnica. |
| **Spec** | Documento que dice **qué** se construye en la slice, para quién, decisiones y qué queda fuera. |
| **Architecture sketch** | Documento que dice **cómo** se organizan las piezas de la slice: tipos, firmas, módulos, seams de prueba, alternativa descartada y porqué. |
| **Ticket** | Tarea vertical y demostrable, con `Blocked by`, que entra en una sesión. |
| **ADR** | Acta corta de una decisión durable del proyecto: contexto, decisión y consecuencias. Responde “por qué”. |
| **Seam** | El punto exacto donde se prueba un comportamiento sin mirar la implementación interna. |
| **Gate** | Evidencia real que hay que mostrar para pasar a la siguiente slice. Si no está, no se pasa. |
| **Verify skill** | Robot probador del proyecto: lanza la app, la maneja como usuario, captura evidencia y limpia. |
| **Chat / sesión** | Una conversación con el agente. Cada chat nuevo arranca sin memoria de los anteriores. |
| **Driver** | El comando que lidera la construcción de una slice: `/implement-spec` o `/poteto-mode`. Nunca los dos en la misma slice. |
| **Flag** | Interruptor de feature (`fix_pr`, `fix_pr_llm`, `billing`, `scanner`) para activar o apagar una función sin desplegar de nuevo. |
| **Worktree** | Copia aislada del repo donde un subagente trabaja sin pisar a otro. Lo manejan los skills; vos no lo creás a mano. |

### 3.2 Qué hace cada rol

| Quién | Hace | No hace |
|---|---|---|
| **Vos** | Decidís, respondés el grill, configurás cuentas con `/wizard`, aprobás spec/arquitectura/tickets, probás como usuario, mirás evidencia y das gates. | No escribís código ni aceptás “compila” como prueba. |
| **Matt skills** | `/grill-with-docs` decide y documenta; `/to-spec` escribe la spec; `/to-tickets` parte en tickets; `/implement-spec` construye con subagentes, TDD y `/code-review`. | No reemplazan tu aprobación ni la verificación real. |
| **pstack skills** | `/architect` da forma antes de codear; `/poteto-mode` construye slices sensibles; `/interrogate` intenta romper el diff; `/create-verification-skill` y `/maintain-verification-skill` crean/actualizan el robot probador; `/wizard` te guía en cuentas. | No deciden alcance de producto por vos. |

### 3.3 Chat nuevo, `/clear` y `/compact`

| Acción | Qué hace | Cuándo se usa |
|---|---|---|
| **Abrir chat nuevo** | Conversación desde cero, mismo repo. El agente lee los archivos. | Para construir o verificar una slice. Es el default del workflow. |
| **`/clear`** | Vacía la conversación actual y deja la ventana limpia. Equivale a chat nuevo reutilizando la ventana. | Al terminar una fase que ya guardó sus archivos (fin de planificación, fin de build, fin de verificación). |
| **`/compact`** | Resume la conversación actual y sigue en el mismo hilo. | Solo si una conversación de planificación se acerca a ~150k tokens antes de terminar spec/arquitectura/tickets, y en un límite de fase. **Nunca** para pasar de planificación a construcción. |

**Regla:** las conversaciones no son memoria. La memoria son los archivos del repo: `GLOSSARY.md`, ADRs, `spec.md`, `architecture.md`, tickets y código.

### 3.4 Comandos y cuándo se usan

| Comando | Qué hace | Cuándo se usa en este sprint |
|---|---|---|
| `/grill-with-docs` | Entrevista para cerrar decisiones; escribe `GLOSSARY.md` y ADRs. | Solo hoy (Paso 1) o si más adelante aparece una decisión de producto realmente abierta. |
| `/to-spec` | Escribe la spec de la slice a partir de lo hablado y los docs. No entrevista. | Chat de planificación de cada slice. |
| `/architect` | Dibuja dos formas, elige una y guarda tipos/firmas/módulos/seams. | Obligatorio en Slices 1, 2, 3, 4, 5b y 6; en 5a y 7 solo si hay forma nueva. |
| `/to-tickets` | Parte la spec/arquitectura en tickets verticales con `Blocked by`. | Chat de planificación de cada slice, después de `/architect`. |
| `/implement-spec` | Construye todos los tickets de una spec: rama de integración, subagentes en worktrees, TDD, `/code-review`. | Driver de Slices 1, 2, 5a, 5b, 6 y 7. |
| `/poteto-mode` | Playbook Feature: traza, arquitecta, delega a subagentes, verifica y commitea. | Driver de Slices 3 y 4, **un ticket por chat**. |
| `/interrogate` | Revisión adversarial del diff; solo sobreviven hallazgos probados con corrida real o test. | Antes de mergear/activar diff de Slice 3, Slice 4, Slice 5b y en hardening si hubo cambios de riesgo. |
| `/wizard` | Script interactivo para pasos humanos: cuentas, claves, `.env`, secrets. | Hoy (cuentas base) y antes de Slice 5b (Stripe). |
| `/create-verification-skill` | Crea `.claude/skills/verify/` y su mapa de features inicial. | Una sola vez, después de construir Slice 1 y desplegar staging. |
| `/maintain-verification-skill` | Actualiza la verify skill y su mapa cuando la app cambia. | Al cerrar cada slice desde la 2 en adelante. |
| `verify` | Ejecuta el recorrido real y captura evidencia. | En el gate de cada slice. |
| `/code-review` | Revisión Standards + Spec. | Lo corre solo `/implement-spec`; no hace falta invocarlo aparte salvo pedido extra. |
| `/tdd` | Ciclo rojo-verde-refactor. | Lo corren los implementadores dentro de `/implement-spec` o `/poteto-mode`. |
| `/retro` | Revisa el sprint y propone mejoras de entorno. | Al cerrar el sprint (15-ene) y/o después del lanzamiento. |
| `/diagnosing-bugs` | Bucle de diagnóstico para bugs que resisten. | Si un bug no se resuelve con el flujo normal. |
| `/wait-what` | Re-explica algo que no se entendió. | En cualquier momento. |

---

## 4. Reglas no negociables

1. **Una slice por vez en el núcleo.** No se abre la siguiente slice del núcleo hasta que la anterior tenga gate verde en staging.
2. **Un driver por slice.** Normal = `/implement-spec`. Sensible (3 y 4) = `/poteto-mode` por ticket. No los dos en la misma slice.
3. **Chat de planificación y chat de construcción son chats distintos.** La planificación deja archivos; la construcción los lee. Entre uno y otro se cierra el chat o se hace `/clear`. No se usa `/compact` para ese corte.
4. **`/architect` se guarda en archivo.** Si no se pide explícitamente, el sketch queda solo en la conversación. Siempre pedir `.scratch/<slice>/architecture.md`.
5. **Orden de planificación:** `/to-spec` → `/architect` → `/to-tickets`. Los tickets se arman después de la arquitectura.
6. **`/implement-spec` no adivina.** Hay que pasarle las rutas de spec, arquitectura y tickets, y dejar el puntero a `architecture.md` dentro de la spec y los tickets.
7. **Nada se declara terminado sin evidencia real en staging.** “Los tests pasan” no reemplaza a `verify` ni a lo que ve el usuario.
8. **Producción con flags apagadas.** `fix_pr`, `fix_pr_llm`, `billing` y `scanner` se activan solo después del gate correspondiente y primero en repos de prueba.
9. **Secretos fuera de git y fuera del chat.** `.env*` en `.gitignore`; los valores se pegan solo en el wizard/archivos, nunca en un prompt.
10. **No se recorta la V1 sin decisión explícita.** Si el tiempo aprieta, se usa el colchón hasta el 9-feb; no se desactiva seguridad ni se llama “V1 completa” a algo parcial.
11. **No se ejecuta código del repositorio analizado** en el revisor ni en el Fix PR V1. La verificación es estática en copia efímera aislada.
12. **Nunca auto-merge.** Ningún PR de fix se fusiona sin un humano. Ninguna escritura ocurre sin clic-confirmación humana por POST.
13. **Si no entendés una pregunta técnica**, respondé: “Explicame en una frase qué cambia para el usuario, cuál es la opción recomendada y qué se pierde con la otra”. Elegí la recomendada salvo que contradiga el PRD o un ADR.
14. **Registrá las decisiones durables.** Si una decisión es difícil de revertir, va a `docs/adr/`. Si es solo de la slice, va en `spec.md` o `architecture.md`.

---

## 5. Archivos y dónde queda guardado todo

| Artefacto | Ruta exacta | Quién lo crea | Cuándo |
|---|---|---|---|
| Glosario del dominio | `GLOSSARY.md` | `/grill-with-docs` | Hoy |
| Decisiones durables (ADRs) | `docs/adr/NNNN-slug.md` | `/grill-with-docs` o pedido explícito a `/architect` | Hoy y cuando surja una decisión durable |
| Tablero del sprint | `.scratch/SPRINT.md` | Vos, en el Paso 0 (plantilla en 6.0) | Hoy, y se actualiza cada día |
| Spec de una slice | `.scratch/<slug>/spec.md` | `/to-spec` | Chat de planificación de cada slice |
| Sketch de arquitectura | `.scratch/<slug>/architecture.md` | `/architect`, pedido explícitamente | Después de `/to-spec`, antes de `/to-tickets` |
| Tickets | `.scratch/<slug>/issues/NN-slug.md` | `/to-tickets` | Chat de planificación, después de arquitectura |
| Skill de verificación | `.claude/skills/verify/SKILL.md` | `/create-verification-skill` | Después de Slice 1 en staging |
| Mapa de features de verify | `.claude/skills/verify/features/README.md` + archivos por feature | `/create-verification-skill` y `/maintain-verification-skill` | Primera vez y cada slice |
| Evidencia de verificación | `verification/evidence/<slug>/` (se pide en el prompt de creación) | La skill `verify` | Cada gate |
| Credenciales locales | `.env.local` (ignorado por git) | `/wizard` | Hoy y antes de Slice 5b |
| Secretos de CI/GitHub | GitHub Actions secrets | `/wizard` | Hoy y antes de Slice 5b |
| Código | Repo + rama de integración + `main` | `/implement-spec` o `/poteto-mode` | Cada build |

### Slugs de este sprint

| Slice | Slug | Carpeta |
|---|---|---|
| 1 | `slice-1-esqueleto` | `.scratch/slice-1-esqueleto/` |
| 2 | `slice-2-inteligencia` | `.scratch/slice-2-inteligencia/` |
| 3 | `slice-3-fix-pr-base` | `.scratch/slice-3-fix-pr-base/` |
| 4 | `slice-4-fix-pr-ia` | `.scratch/slice-4-fix-pr-ia/` |
| 5a | `slice-5a-onboarding-confianza` | `.scratch/slice-5a-onboarding-confianza/` |
| 5b | `slice-5b-cobro` | `.scratch/slice-5b-cobro/` |
| 6 | `slice-6-escaner` | `.scratch/slice-6-escaner/` |
| 7 | `slice-7-lanzamiento` | `.scratch/slice-7-lanzamiento/` |
| Hardening | `hardening` | `.scratch/hardening/` |

### Qué significa cada archivo, en una frase

- **`spec.md`** responde **qué** se construye en esta slice, para quién, con qué decisiones y qué queda fuera.
- **`architecture.md`** responde **cómo** se organizan las piezas de esta slice: tipos, firmas, módulos, seams de prueba, alternativa descartada y rationale. No es código de implementación.
- **Cada ticket** responde **qué tarea concreta** hace un subagente y de qué otros tickets depende (`Blocked by`). Vive en su propio archivo.
- **Cada ADR** responde **por qué** el proyecto tomó una decisión durable. No se borra: si cambia, se crea otra ADR que reemplaza a la anterior.
- **La verify skill** responde **cómo se prueba de verdad** la app como usuario y dónde queda la evidencia.

---

## 6. Preparación única — hoy 21-dic-2026

Orden exacto de hoy:

1. Paso 0: git init, `.gitignore`, tablero `.scratch/SPRINT.md`.
2. Paso 1: **Chat A** de planificación de Slice 1 (grill + spec + architect + tickets).
3. Paso 2: **Chat B** de wizard (cuentas base).
4. Paso 3: **Chat C** de construcción de Slice 1 (empieza el 22-dic; podés dejarlo listo hoy).
5. Paso 4: **Chat D** de verificación (cuando Slice 1 esté desplegada en staging).

### Antes del Paso 0 — si construís en WSL

Copiá **toda** la carpeta (docs, `.agents/skills/`, `AGENTS.md`, `docs/`, este workflow), no solo este archivo:

```bash
cp -r /mnt/c/Users/samue/Desktop/ask-matt ~/kobudo
cd ~/kobudo
```

Trabajá desde `~/kobudo` (filesystem Linux, no `/mnt/c`) y corré ahí el Paso 0 y todos los chats. En ese entorno comprobá que OpenCode vea las skills: las de ask-matt viajan en `.agents/skills/` dentro de la carpeta; las de pstack (`/poteto-mode`, `/interrogate`, `/architect`, `/create-verification-skill`, etc.) tienen que estar instaladas en el OpenCode de WSL (no se comparten solas con Windows). Tené también `git` con identidad configurada, `gh` autenticado (el wizard escribe secrets) y Node/pnpm cuando el stack lo pida.

### Paso 0 — Repo, `.gitignore` y tablero (15 min)

En WSL (o Git Bash):

```bash
cd ~/kobudo   # ajustá si elegiste otra carpeta
git init
git status
```

Si git pide identidad:

```bash
git config user.name "Tu Nombre"
git config user.email "tu@email.com"
```

Creá en la raíz un archivo `.gitignore` con exactamente estas líneas:

```gitignore
.env
.env.local
.env.*.local
node_modules/
.next/
dist/
```

Creá `.scratch/SPRINT.md` con esta plantilla:

```markdown
# Sprint Kobudo V1 — estado

## Gates
- [ ] Gate 8-ene: núcleo + Fix PR + onboarding/cobro E2E en staging
- [ ] Gate 15-ene: V1 feature-complete en staging/privado con evidencia
- [ ] Gate 30: 3-feb-2027
- [ ] Go/no-go: 5-feb-2027
- [ ] Lanzamiento: 9-feb-2027

## Slices

| Slice | Planificación | Construcción | Verify staging | Gate | Notas |
|---|---|---|---|---|---|
| 1. Esqueleto | [ ] | [ ] | [ ] | [ ] | |
| 2. Inteligencia | [ ] | [ ] | [ ] | [ ] | |
| 3. Fix PR base | [ ] | [ ] | [ ] | [ ] | |
| 4. Fix PR IA | [ ] | [ ] | [ ] | [ ] | |
| 5a. Onboarding/confianza | [ ] | [ ] | [ ] | [ ] | |
| 5b. Cobro | [ ] | [ ] | [ ] | [ ] | |
| 6. Escáner | [ ] | [ ] | [ ] | [ ] | |
| 7. Lanzamiento V1 | [ ] | [ ] | [ ] | [ ] | |
| Hardening | [ ] | [ ] | [ ] | [ ] | |

## Bloqueos de hoy
-
```

Commiteá:

```bash
git add -A
git commit -m "chore: initialize Kobudo Security sprint workspace"
```

No corras `/setup-pstack` si ya está configurado (en Windows lo está; en WSL verificá que pstack esté instalado en ese entorno). El tracker es local: `.scratch/<slug>/spec.md` y `.scratch/<slug>/issues/NN-slug.md`.

**Listo cuando:** `git status` funciona, `.gitignore` existe, `.scratch/SPRINT.md` existe.

### Paso 1 — Chat A: planificación completa de la Slice 1 (hoy, 90–120 min)

Abrí un chat nuevo. Este chat va a hacer cuatro cosas en orden, **sin cerrarse ni hacer `/clear` entre ellas**:

1. `/grill-with-docs` (decisiones de stack y slices).
2. `/to-spec` de Slice 1.
3. `/architect` de Slice 1 (guarda `architecture.md`).
4. `/to-tickets` de Slice 1.

#### 1.1 Tu primer prompt: el grill

Copiá y enviá exactamente:

```text
/grill-with-docs Arranco el sprint solo-dev para construir TODA la V1 de Kobudo Security definida en PRD-Kobudo-Security.md, sin expansiones. Tengo 26 días (21-dic-2026 a 15-ene-2027) a 9–10 h/día y agentes que escriben código; yo dirijo, pruebo y doy los gates. Cerrá con timebox de 60 minutos: (1) stack aburrido y gestionado —default: TypeScript + Next.js + Postgres gestionado + Vercel + Stripe + GitHub App + LLM con salida estructurada—; (2) confirmá o ajustá, con justificación, las slices verticales ya definidas en WORKFLOW-KOBUDO-V1.md sección 8 y su orden (no las inventes desde cero); (3) las decisiones abiertas de permisos, seguridad, LLM y cobro. Usá PRD-Kobudo-Security.md como fuente de alcance, 06-fix-pr-v1.md para Fix PR, pricing-strategy.md para planes y 00-indice-friccion-cero-top5.md solo para orden de construcción. Spec 07, Trust Center completo, Founding Benchmark y E-Fix quedan fuera de V1. Dejá GLOSSARY.md y ADRs en docs/adr/. No implementes código.
```

**Qué tenés que hacer mientras responde:**

- Respondé las preguntas de producto/stack con las decisiones de la sección 10 o con la opción recomendada.
- Si una pregunta es técnica y no la entendés, usá la frase de la regla 13.
- Si a los 60 minutos quedan decisiones abiertas, pedí: “Cerrá el grill: elegí la opción recomendada para lo que quede abierto, registrala en un ADR y pasemos a la spec”.
- No le pidas que implemente nada.

**Qué queda guardado:** `GLOSSARY.md`, ADRs en `docs/adr/`, y la confirmación de las slices de la sección 8 (si el grill propone fusionar, dividir o reordenar alguna, se registra el ajuste y se actualiza `WORKFLOW-KOBUDO-V1.md`). Verificá que existan. Si no existen, pedí: “Escribí `GLOSSARY.md` y las ADRs de las decisiones de hoy en `docs/adr/` antes de seguir”.

**Listo cuando:** podés nombrar el stack, las 7 slices y las reglas de permisos/seguridad/cobro sin dudar, y los archivos existen.

#### 1.2 `/to-spec` de Slice 1 (mismo chat)

Copiá y enviá:

```text
/to-spec Spec de la Slice 1 — esqueleto vertical. Objetivo: instalar la GitHub App de staging en un repo de prueba, recibir el webhook de PR, leer el diff, correr 2–3 reglas deterministas de alta señal sobre un lenguaje (default TypeScript/JavaScript), publicar un único comentario agregado por PR y un Check, y re-chequear en cada push resolviendo lo corregido sin repetir ni reabrir. Sin Fix PR, sin LLM, sin cobro, sin escáner ni onboarding; eso pertenece a otras slices. Mostrame los seams de prueba y confirmalos conmigo antes de publicar la spec. Publicá en .scratch/slice-1-esqueleto/spec.md y dejá el contexto listo para /architect y /to-tickets.
```

**Qué hacés:** cuando proponga los seams, pedí que te explique en una frase qué vas a poder probar en cada uno; confirmá. No inventes cambios de alcance.

**Qué queda guardado:** `.scratch/slice-1-esqueleto/spec.md`.

#### 1.3 `/architect` de Slice 1 (mismo chat)

Copiá y enviá:

```text
/architect Diseñá la forma de la Slice 1 antes de escribir código: Finding con ID estable, ReviewRun, estado del PR/comentario, Rule como función pura sobre el diff, formatter del comentario único, adaptador de GitHub, persistencia y re-chequeo. Dame dos formas alternativas, elegí una y explicá el porqué. Guardá el sketch aprobado (tipos, firmas, módulos, seams de prueba, alternativa descartada y rationale) en .scratch/slice-1-esqueleto/architecture.md. No implementes código.
```

**Qué hacés:** pedí que te explique la opción elegida en dos frases y aprobala. Verificá que el archivo `.scratch/slice-1-esqueleto/architecture.md` exista al terminar. Si la decisión de arquitectura es difícil de revertir, pedí además un ADR en `docs/adr/`.

**Qué queda guardado:** `.scratch/slice-1-esqueleto/architecture.md`.

#### 1.4 `/to-tickets` de Slice 1 (mismo chat)

Copiá y enviá:

```text
/to-tickets Partí la spec de la Slice 1 en tickets verticales, cada uno demostrable y de una sola sesión, con Blocked by correcto. Usá la arquitectura de .scratch/slice-1-esqueleto/architecture.md como contrato de diseño y referenciá esa ruta como contexto en cada ticket. Publicá en .scratch/slice-1-esqueleto/issues/. Antes de publicar mostrame la lista con título, Blocked by y qué entrega cada ticket para que la apruebe.
```

**Qué revisás antes de aprobar:**

- ¿Cada ticket entrega algo observable de punta a punta?
- ¿Los `Blocked by` tienen sentido? (por ejemplo, persistencia antes del comentario; webhook antes de reglas)
- ¿Ninguno es “hacer toda la base de datos” ni “hacer toda la UI”?
- ¿Cada ticket referencia `.scratch/slice-1-esqueleto/architecture.md` como contexto?

**Qué queda guardado:** `.scratch/slice-1-esqueleto/issues/01-....md`, `02-...`, etc.

#### 1.5 Cerrar el chat de planificación

Commiteá todo desde la terminal:

```bash
git add -A
git commit -m "docs(slice-1): add grill decisions, spec, architecture and tickets"
```

Recién ahora cerrá el Chat A o hacé `/clear`. **No uses `/compact` para pasar a la construcción.**

### Paso 2 — Chat B: wizard de cuentas base (hoy, 60–90 min)

Abrí un chat nuevo. El wizard es un script bash: en WSL corre nativo; si estás en Windows, usá Git Bash o WSL. Copiá y enviá:

```text
/wizard Usá las decisiones de GLOSSARY.md y docs/adr/ para guiarme a dejar listas las cuentas de staging de la V1: GitHub App única de staging con los permisos indicados en 06-fix-pr-v1.md, repo de prueba con PRs sembrados (uno con vulnerabilidad resoluble por plantilla, uno contextual y uno limpio), hosting, Postgres gestionado, API key del LLM con retención cero y tope de gasto, y dominio si ya lo tengo. Abrí cada URL, decime qué clic hacer y qué copiar, guardá los valores en .env.local y en los secrets de GitHub, y no muestres secretos en el chat. Dejame un resumen de qué quedó configurado y qué falta.
```

**Qué hace el wizard:** genera un script bash interactivo que abre cada URL, te indica qué clic y qué copiar, guarda los valores en `.env.local` y secrets, y confirma cada etapa.

**Reglas:**

- Nunca pegues secretos en el chat; solo en la terminal cuando el script los pida.
- Verificá que `.env.local` esté en `.gitignore` antes de guardar nada.
- Si el script falla, pedile al agente que lo corrija y lo vuelva a generar; no lo edites a ciegas.
- Si los PRs sembrados no los crea el wizard, abrí un chat corto y pedí: “Creá en el repo de prueba los 3 PRs sembrados descritos en `GLOSSARY.md`/spec, con un README de qué demuestra cada uno”.

**Cuándo se vuelve a usar `/wizard`:** antes de la Slice 5b, para Stripe test (productos/precios Indie, Pro, Team, Repo mensual y anual, webhook, portal de cliente y tarjeta de prueba). No hace falta en cada slice.

**Listo cuando:** GitHub App de staging existe, repo de prueba con PRs sembrados existe, hosting/Postgres/LLM key configurados, `.env.local` y secrets cargados.

### Paso 3 — Chat C: construir Slice 1 (22–24 dic; chat nuevo)

Abrí un chat nuevo. Copiá y enviá:

```text
/implement-spec Implementá la Slice 1 completa usando:
- spec: .scratch/slice-1-esqueleto/spec.md
- arquitectura: .scratch/slice-1-esqueleto/architecture.md (es contrato de diseño; si algo debe desviarse, reportalo antes de cambiarla)
- tickets: .scratch/slice-1-esqueleto/issues/

Leé también GLOSSARY.md y docs/adr/. Al terminar, mostrame: tickets cerrados, resultado de /code-review, tests que corrieron y cómo se despliega a staging. No inventes alcance fuera de la spec.
```

**Qué pasa:**

- `/implement-spec` crea una rama de integración, lee la spec y los tickets como grafo de tareas.
- Lanza subagentes implementadores en worktrees, uno por ticket, cada uno con TDD.
- Integra, corre `/code-review` sobre la rama, resuelve los hallazgos y cierra los tickets.
- Te devuelve un resumen. No necesitás leer todo el código; sí leer el resumen y el resultado de la revisión.

**Qué hacés al terminar:**

- Si el resumen está limpio y no hay hallazgos graves abiertos, mergeá la rama de integración a `main` como indique el agente (o pedile que te diga el comando exacto y ejecutalo).
- El hosting conectado a `main` despliega staging automáticamente.
- Si algo falló o quedó abierto, no avances: pedí que lo arregle en la misma sesión o abrí un ticket de fix y resolvelo.

### Paso 4 — Chat D: crear el robot de verificación y dar el gate de Slice 1 (1–2 h)

Con Slice 1 desplegada en staging, abrí un chat nuevo (o seguí en el de construcción si está limpio). Copiá y enviá:

```text
/create-verification-skill Creá la skill de verificación del proyecto para manejar la app como usuario real en staging: instalar la GitHub App en el repo de prueba, abrir o usar un PR sembrado, verificar el comentario único, el Check y el re-chequeo en un push que corrige, capturar evidencia y limpiar. Guardá la evidencia en verification/evidence/. Dejá el mapa de features inicial en .claude/skills/verify/features/ y probá la skill una vez de punta a punta.
```

**Qué queda guardado:** `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/features/` y evidencia en `verification/evidence/`.

**Gate de Slice 1 (tiene que estar todo):**

- [ ] Un PR sembrado en staging recibe un comentario único y un Check.
- [ ] Un push que corrige el hallazgo lo resuelve; no se repite ni se reabre.
- [ ] `verify` corre E2E contra staging sin intervención manual y deja evidencia.
- [ ] `/code-review` de la rama no tiene hallazgos graves abiertos.
- [ ] No hay secretos commiteados.

Si está verde: actualizá `.scratch/SPRINT.md`, hacé commit y `/clear`. Si está rojo: no pases a Slice 2; arreglá y repetí `verify`.

---

## 7. El ciclo estándar de una slice

Para cada slice desde la 2 hasta la 7 (y hardening), el ciclo es siempre el mismo:

### 7.1 Chat de planificación (chat nuevo, 30–60 min)

1. Prompt con fuentes, objetivo, alcance y fuera de alcance de la slice.
2. `/to-spec` → confirmar seams → queda `.scratch/<slug>/spec.md`.
3. Si la slice tiene arquitectura obligatoria (o el agente detecta forma nueva): `/architect` → guardar `.scratch/<slug>/architecture.md`.
4. `/to-tickets` → revisar y aprobar → quedan `.scratch/<slug>/issues/NN-*.md`.
5. Commit de los archivos.
6. Cerrar el chat o `/clear`.

### 7.2 Chat de construcción (chat nuevo)

**Slice normal (driver `/implement-spec`):**

```text
/implement-spec Implementá la Slice N completa usando:
- spec: .scratch/<slug>/spec.md
- arquitectura: .scratch/<slug>/architecture.md (si existe; contrato de diseño; si algo debe desviarse, reportalo antes de cambiarla)
- tickets: .scratch/<slug>/issues/

Leé GLOSSARY.md y docs/adr/. No agregues alcance fuera de la spec. Al terminar, mostrame tickets cerrados, resultado de /code-review, tests y cómo se despliega a staging.
```

Después: merge a `main` si la revisión está limpia → staging se despliega.

**Slice sensible (Slices 3 y 4; driver `/poteto-mode` por ticket):**

- Etiquetá el inicio de la slice antes del primer ticket: `git tag slice-3-start` o `git tag slice-4-start`.
- Para cada ticket, en orden de dependencias (`Blocked by` resuelto), abrí un chat nuevo:

```text
/poteto-mode Implementá solo el ticket .scratch/<slug>/issues/NN-slug.md. Contexto: spec .scratch/<slug>/spec.md, arquitectura .scratch/<slug>/architecture.md, GLOSSARY.md y docs/adr/. Check de done: los criterios del ticket y su verificación. No toques otros tickets. Si necesitás desviarte de la arquitectura, reportalo antes de cambiarla. Mostrame qué construiste, qué elegiste y por qué, y la evidencia de verificación.
```

- Al terminar cada ticket: si la verificación y la revisión están verdes, mergeá su PR/rama a `main` y hacé `/clear`. Siguiente ticket en chat nuevo.
- Antes de activar flags o mergear el cierre de la slice, corré `/interrogate` con el rango `git diff slice-N-start..HEAD` (ver prompt exacto en cada slice).

### 7.3 Verificación y gate (chat nuevo o el de construcción si está limpio)

1. Si es la primera slice con features nuevas: `/maintain-verification-skill` con el pedido de actualizar el mapa y los journeys.
2. Pedir que corra `verify` contra staging (no contra local si el gate es staging).
3. Revisar evidencia en `verification/evidence/<slug>/`.
4. Si verde: commit, actualizar `.scratch/SPRINT.md`, `/clear`.
5. Si rojo: no se avanza. Se arregla en la slice y se repite `verify`.

### 7.4 Regla de flags

- `fix_pr`: nace apagada; se activa en staging para Slice 3 y en prod solo tras gate y en repo de prueba.
- `fix_pr_llm`: nace apagada; se activa en staging para Slice 4; en prod solo tras gate, primero en repo de prueba.
- `billing`: nace apagada; en staging usa Stripe test; en prod solo tras gate.
- `scanner`: nace apagada; en staging se activa para Slice 6; en prod tras gate.
- Cualquier kill switch definido en las specs (Fix PR, IA) debe quedar implementado y probado.

---

## 8. Las slices en detalle

**Las slices ya están definidas en este documento.** No se inventan desde cero en el grill ni en cada chat de planificación. El grill del Paso 1 solo las confirma o propone un ajuste justificado (fusionar, dividir o reordenar); si lo hay, se aprueba y se actualiza esta sección y el calendario. Lo que **todavía no existe** y se crea en el chat de planificación de cada slice es su `spec.md`, su `architecture.md` (cuando corresponde) y sus tickets en `.scratch/<slug>/`.

### 8.1 Slice 1 — Esqueleto vertical

- **Slug:** `slice-1-esqueleto`
- **Fechas:** planificación hoy 21-dic; construcción y verificación 22–24 dic.
- **Driver:** `/implement-spec`.
- **Arquitectura:** obligatoria, ya hecha en Paso 1.
- **Gate:** el de la sección 6, Paso 4.
- **Ya cubierto arriba:** prompts de grill, `/to-spec`, `/architect`, `/to-tickets`, `/implement-spec`, `/create-verification-skill`.

### 8.2 Slice 2 — Inteligencia, validación selectiva y feedback

- **Slug:** `slice-2-inteligencia`
- **Fechas:** 25–27 dic.
- **Objetivo:** análisis contextual con LLM (contexto acotado, salida estructurada validada contra esquema, proveedor con retención cero/no entrenamiento, tope de gasto, texto del PR como dato y no instrucción); validación selectiva cuando sea viable; feedback “Esto no es un problema” con motivo y “Explicame más simple”; el feedback ajusta comentarios futuros del mismo repo/patrón; eventos de precisión sin exponer código.
- **Fuera:** Fix PR, cobro, onboarding, escáner.
- **Driver:** `/implement-spec`; arquitectura obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 2 — inteligencia y ciclo de vida del hallazgo. Objetivo: sumar análisis contextual con LLM (contexto acotado, salida estructurada, texto del PR como dato y no instrucción), validación selectiva cuando sea viable (ORM/parameterized, código muerto/fixtures, secretos cifrados/placeholders), feedback en el PR ("Esto no es un problema" con motivo y "Explicame más simple") que ajuste comentarios futuros del repo/patrón y alimente la medición de precisión sin exponer código. Reusar comentario único, Check y re-chequeo de Slice 1. Fuera: Fix PR, cobro, onboarding, escáner. Usá GLOSSARY.md y docs/adr/. Mostrame los seams y confirmalos antes de publicar en .scratch/slice-2-inteligencia/spec.md.
```

```text
/architect Diseñá el seam del analizador contextual y el validador selectivo: entrada (diff + contexto acotado), salida estructurada validada contra esquema, proveedor LLM con retención cero y tope de gasto, defensas de prompt injection, relación con hallazgos existentes y supresión por feedback. Guardá el sketch aprobado (tipos, firmas, módulos, seams y rationale) en .scratch/slice-2-inteligencia/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 2 en tickets verticales con Blocked by, de una sesión cada uno, referenciando .scratch/slice-2-inteligencia/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-2-inteligencia/issues/.
```

**Chat de construcción (nuevo):** usá la plantilla `/implement-spec` de 7.2 con `slice-2-inteligencia`.

**Verificación (`/maintain-verification-skill` + `verify`):**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 2: análisis contextual, validación selectiva y feedback. Agregá los journeys nuevos sin debilitar los existentes. Después corré verify contra staging con un PR sembrado contextual y un PR con patrón seguro, y mostrame evidencia y fallos.
```

**Gate 27-dic:**

- [ ] Un PR sembrado con problema contextual recibe un hallazgo explicable con evidencia.
- [ ] Un patrón seguro (por ejemplo ORM/parameterized) no genera falso positivo.
- [ ] “Esto no es un problema” con motivo evita que el mismo hallazgo se repita en el mismo repo/patrón.
- [ ] “Explicame más simple” devuelve una explicación más llana.
- [ ] Los logs/eventos no contienen código del cliente ni secretos.
- [ ] `verify` E2E verde en staging con evidencia.

### 8.3 Slice 3 — Fix PR base: tarjeta, plantillas y camino de escritura

- **Slug:** `slice-3-fix-pr-base`
- **Fechas:** 28–31 dic.
- **Objetivo:** tarjeta de fix con acciones ordenadas; Fix PR fast path con plantillas deterministas; página de confirmación propia con POST autenticado (nunca escritura por GET); authz + CSRF; rama `kobudo/fix/<pr>-<batch>` desde el head del PR original; PR draft contra la rama head del PR original, mismo repo; forks y ramas protegidas caen a `Apply suggestion`/copiar; máximo 5 hallazgos por Fix PR; máximo 1 PR de fix abierto por PR original; dedupe; auditoría; flag `fix_pr` y kill switch; sin merge ni push a `main` ni a la rama del autor; nunca escribir sin clic.
- **Fuentes:** `06-fix-pr-v1.md`, PRD §7.1/§7.2/§8, ADRs del grill.
- **Driver:** `/poteto-mode` por ticket + `/interrogate` antes de activar/mergear cierre.
- **Arquitectura:** obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 3 — Fix PR base y camino de escritura. Leé 06-fix-pr-v1.md y el PRD. Objetivo: tarjeta de fix con acciones ordenadas; plantillas deterministas como fast path; página de confirmación con POST autenticado, authz y CSRF (el enlace del comentario nunca escribe por GET); creación de rama kobudo/fix/<pr>-<batch> desde el head del PR original y PR draft contra la rama head del PR original, solo mismo repo; forks y ramas protegidas caen a Apply suggestion/copiar fix; máximo 5 hallazgos por Fix PR; máximo 1 PR de fix abierto por PR original; dedupe; auditoría; flag fix_pr y kill switch; prohibido merge, push a main o a la rama del autor. Fuera: path IA, sandbox de ejecución, tests/build del repo, botón en Checks (Spec 08) y /kobudo fix (Spec 09). Usá GLOSSARY.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-3-fix-pr-base/spec.md.
```

```text
/architect Diseñá el camino de escritura y la máquina de estados del Fix PR base: hallazgo elegible → confirmación POST (authz/CSRF, un solo uso si aplica) → generación de parche por plantilla → verificación de allowlist de refs y rama destino → creación de rama/commit/PR draft → auditoría → estados y dedupe → kill switch. Definí también la tarjeta de fix y el fallback a Apply suggestion/copiar. Guardá el sketch aprobado en .scratch/slice-3-fix-pr-base/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 3 en tickets verticales y de una sesión, con Blocked by, referenciando .scratch/slice-3-fix-pr-base/architecture.md como contexto. Publicá en .scratch/slice-3-fix-pr-base/issues/ después de mostrarme la lista para aprobar.
```

**Antes de construir:** etiquetá el inicio del diff:

```bash
git tag slice-3-start
```

**Construcción:** un chat nuevo por ticket con el prompt de `/poteto-mode` de 7.2, usando `slice-3-fix-pr-base`. Mergeá cada ticket a `main` solo si su verificación está verde, siempre con `fix_pr` apagada. Secuencia exacta antes de probar el flujo: (1) mergear tickets con la flag apagada; (2) correr `/interrogate` sobre el diff; (3) corregir cualquier blocker y repetir `/interrogate`; (4) recién entonces activar `fix_pr` en staging; (5) correr `verify`. En producción `fix_pr` sigue apagada hasta el gate y se habilita solo en repo(s) de prueba.

**Interrogatorio antes de activar la flag (con `fix_pr` todavía apagada):**

```text
/interrogate Revisá el diff completo de la Slice 3 desde slice-3-start hasta HEAD (o la rama de integración). Intentá romper: authz, CSRF, confirmación por GET, allowlist de refs, path traversal de nombres de rama, escritura fuera de kobudo/fix/..., push a main o a la rama del autor, PR duplicado, forks, branch protection, replay de confirmación, condiciones de carrera, dedupe y fuga de tokens. Solo reportá hallazgos que se prueben con una corrida real o un test; no des nada por bueno sin evidencia.
```

**Verificación (`/maintain-verification-skill` + `verify`):**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 3: tarjeta de fix, confirmación por POST, creación de rama y PR draft, fallback Apply suggestion/copiar y Fix verificado. Después corré verify contra staging con un PR sembrado resoluble por plantilla y mostrame evidencia y fallos.
```

**Gate 31-dic:**

- [ ] Hallazgo con plantilla → `Abrir PR de fix` → página de confirmación → POST → rama `kobudo/fix/...` → PR draft contra la rama head → merge manual → “Fix verificado”.
- [ ] Sin POST no hay escritura; abrir el enlace por GET no escribe.
- [ ] Authz, CSRF, dedupe, allowlist, 1 PR abierto por PR original, máximo 5 hallazgos y kill switch probados.
- [ ] Forks, ramas protegidas y parches no aplicables caen a `Apply suggestion`/copiar.
- [ ] `/interrogate` no deja blockers abiertos.
- [ ] `verify` E2E verde en staging con evidencia; `fix_pr` apagada por defecto en prod.

### 8.4 Slice 4 — Fix PR IA-first y verificación estática

- **Slug:** `slice-4-fix-pr-ia`
- **Fechas:** 1–4 ene.
- **Objetivo:** path IA para hallazgos sin plantilla: contexto acotado, salida estructurada, defensas de prompt injection, copia efímera aislada, aplicación del parche, verificación estática (el hallazgo desaparece y no aparecen hallazgos nuevos; re-análisis contextual en hallazgos contextuales; políticas de diff), máximo 1 reintento; cupo de IA/costos; flag `fix_pr_llm` y kill switch; fallback a plantilla/`Apply suggestion`/copiar. Sin sandbox de ejecución ni tests/build del repo.
- **Driver:** `/poteto-mode` por ticket + `/interrogate`.
- **Arquitectura:** obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 4 — Fix PR IA-first y verificación estática. Leé 06-fix-pr-v1.md y el PRD. Objetivo: para hallazgos verificables sin plantilla, generar el parche server-side con contexto acotado y salida estructurada, defendido contra prompt injection (texto del PR como dato), aplicarlo en una copia efímera aislada sin red ni secretos, verificar estáticamente que el hallazgo desaparece y no aparecen hallazgos nuevos (reglas + re-análisis contextual), máximo 1 reintento, políticas de diff, cupo de IA/costos, flag fix_pr_llm y kill switch, fallback a plantilla/Apply suggestion/copiar. Sin sandbox de ejecución, sin ejecutar código del repo, sin tests/build del repo. Fuera: agente que corrige CI, check bloqueante, MCP/CLI. Usá GLOSSARY.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-4-fix-pr-ia/spec.md.
```

```text
/architect Diseñá el pipeline de parche con IA: constructor de contexto acotado, esquema de salida estructurada, frontera de prompt injection, abstracción de copia efímera aislada, aplicador de diff, verificador estático y contextual, políticas de diff, estados/reintento, cupo/costos y relación con el Fix PR base. Guardá el sketch aprobado en .scratch/slice-4-fix-pr-ia/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 4 en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-4-fix-pr-ia/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-4-fix-pr-ia/issues/.
```

**Antes de construir:**

```bash
git tag slice-4-start
```

**Construcción:** chat nuevo por ticket con `/poteto-mode` (plantilla 7.2), `slice-4-fix-pr-ia`. `fix_pr_llm` apagada por defecto. Secuencia exacta: (1) mergear tickets con la flag apagada; (2) correr `/interrogate` + suite de inyección sobre el diff; (3) corregir blockers y repetir; (4) recién entonces activar `fix_pr_llm` en staging con proveedor LLM configurado y tope de gasto; (5) correr `verify`. En producción sigue apagada hasta el gate y se habilita solo en repo(s) de prueba.

**Interrogatorio + pruebas de inyección (con `fix_pr_llm` todavía apagada):**

```text
/interrogate Revisá el diff completo de la Slice 4 desde slice-4-start hasta HEAD. Intentá romper: inyección de instrucciones en título/descripción/código/diff del PR, escape de formato/JSON, ruta de archivo fuera del repo, escritura de archivos arbitrarios, parches que tocan archivos prohibidos, verificación falsa de “Fix verificado”, reintentos infinitos, fuga de contexto entre PRs, uso de red/secretos en la copia efímera, costos sin tope y bypass de cupo. Solo reportá lo que se pruebe con una corrida real o un test. Incluí una suite de casos de prompt injection en la verificación.
```

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 4: path IA de Fix PR con verificación estática, fallback y “Fix verificado”. Después corré verify contra staging con un PR sembrado que requiera parche contextual y mostrame evidencia y fallos.
```

**Gate 4-ene:**

- [ ] Hallazgo contextual elegible → confirmación → parche IA → copia efímera → verificación estática → PR draft; “Fix verificado” solo tras re-chequeo real.
- [ ] Si la verificación falla o el parche no aplica, no se abre PR y queda el fallback.
- [ ] Defensas de prompt injection y suite de inyección pasan; sin acceso a red/secretos en la copia efímera.
- [ ] 1 PR abierto por PR original, máximo 5 hallazgos, cupo de IA/costos respetados, kill switch probado.
- [ ] `/interrogate` sin blockers; `verify` E2E verde en staging.

### 8.5 Slice 5a — Onboarding mínimo y confianza

- **Slug:** `slice-5a-onboarding-confianza`
- **Fechas:** 5–6 ene.
- **Objetivo:** onboarding self-serve mínimo: pantalla de permisos/privacidad antes de instalar; login GitHub; instalar App única; detección automática de stack y repo sugerido; escaneo acotado de hasta 3 PRs recientes (≤90 días) sin comentar PRs históricos; primer hallazgo en la misma sesión; checklist de activación visible; estados de fallback (sin hallazgos, sin PRs, admin pendiente mínimo, error/timeout). Trust Center básico: permisos, qué se lee y escribe, retención, DPA, subencargados, cobertura actual, límites del revisor, sin ejecutar código, sin guardar código, contenido del PR como dato y no como instrucción.
- **Fuera:** wizard extendido con demo/elección de modo (Spec 02), deep-link con repo preseleccionado y pantalla completa de admin pendiente (Spec 04), Trust Center completo con métricas públicas/VDP/plan de incidentes, Founding Benchmark.
- **Driver:** `/implement-spec`; arquitectura obligatoria solo si hay más de un estado de onboarding; si se corre `/architect`, guardar `architecture.md` igual que siempre.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 5a — onboarding mínimo y confianza. Objetivo: pantalla de permisos y privacidad antes de instalar; login con GitHub; instalación de la App única; detección automática de stack y repo sugerido; escaneo acotado de hasta 3 PRs recientes (≤90 días) sin comentar históricos; primer hallazgo en la misma sesión; checklist de activación visible; fallbacks para sin hallazgos, sin PRs, admin pendiente mínimo (mensaje y salida a /scan/local) y error/timeout. Trust Center básico con permisos, qué se lee y escribe, retención, DPA, subencargados, cobertura actual, límites del revisor, sin ejecutar código, sin guardar código y contenido del PR como dato. Fuera: Spec 02, Spec 04, wizard extendido, deep-link, pantalla completa de admin pendiente, Trust Center completo, métricas públicas, VDP, plan de incidentes, Founding Benchmark. Usá GLOSSARY.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-5a-onboarding-confianza/spec.md.
```

```text
/to-tickets Partí la spec de la Slice 5a en tickets verticales de una sesión con Blocked by. Publicá en .scratch/slice-5a-onboarding-confianza/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `slice-5a-onboarding-confianza` (plantilla 7.2).

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 5a: pantalla de permisos, onboarding mínimo, repo sugerido, escaneo de hasta 3 PRs recientes sin comentar históricos, primer hallazgo en sesión y checklist de activación. Después corré verify contra staging con una cuenta/repo de prueba y mostrame evidencia y fallos.
```

**Gate 6-ene:**

- [ ] Cuenta nueva ve pantalla de permisos/privacidad antes de instalar.
- [ ] Instala la App en un repo de prueba, ve repo sugerido y primer hallazgo en la misma sesión vía escaneo acotado de hasta 3 PRs recientes.
- [ ] No comenta PRs históricos ni publica Checks en ellos.
- [ ] Checklist de activación visible; fallbacks funcionan.
- [ ] Trust Center básico publicado y enlazado; sin métricas públicas/VDP/plan de incidentes.
- [ ] `verify` E2E verde en staging.

### 8.6 Slice 5b — Cobro self-serve, trial y planes

- **Slug:** `slice-5b-cobro`
- **Fechas:** 6–8 ene (se solapa el 6 con el cierre de 5a).
- **Objetivo:**
  - Trial de 14 días sin tarjeta como estado propio de la app, con límites de Pro visibles; no auto-cobra al terminar.
  - Planes: **Indie** USD 19/mes (anual USD 190/año), 1 dev activo + 1 repo privado, 5 validaciones/mes, 30 días de historial, reglas deterministas + validación selectiva, fix estándar y feedback; sin equipo/SSO/API/reglas custom; upgrade forzado self-serve al sumar segundo repo o dev. **Pro** USD 29/dev activo/mes (anual USD 24/dev/mes), todos los repos seleccionados, 30 validaciones/mes por org, retención 90 días. **Team** USD 49/dev activo/mes (anual USD 41/dev/mes), todo Pro + 150 validaciones/mes, retención 12 meses, soporte prioritario por email y acceso anticipado. **Repo** USD 59/repo activo/mes (anual USD 49/repo/mes), hasta 5 devs activos, todos los PRs del repo, 30 validaciones/mes por repo; devs extra a USD 29/dev/mes. Sin mínimo de asientos; anual con 2 meses de descuento; impuestos en checkout.
  - Stripe Checkout + portal de cliente; cupos visibles en dashboard y comentario del PR; CTA de upgrade en contexto (Indie→Pro/Repo/Team al sumar repo o dev; Pro→Team; Repo→por dev); al finalizar el trial, recomendación Indie si 1 repo/1 dev o Pro/Repo/Team si tiene más, y resumen de valor automático (PRs revisados, hallazgos reales, correcciones aplicadas, tiempo estimado ahorrado).
  - Aplicar la cuota de Fix PR/IA decidida en ADR; default: 10 Fix PRs/mes/repo, cada Fix PR con IA consume 1 validación del plan, las plantillas no consumen cupo de IA.
- **Fuera:** Launch Pack, Plan Agencia, facturación vía GitHub Marketplace, Descuento Fundadores automático (solo se menciona como regla comercial; no hace falta implementarlo si no está en el checkout), planes custom, overage automático de validaciones (se ofrece upgrade o créditos).
- **Driver:** `/implement-spec`; arquitectura obligatoria; `/wizard` para Stripe; `/interrogate` antes de mergear/activar el diff de cobro.

**Antes de planificar: pasada de `/wizard` para Stripe test**

```text
/wizard Vamos a preparar Stripe en modo test para la Slice 5b de Kobudo. Guiame para crear productos y precios Indie, Pro, Team y Repo en mensual y anual según PRD y pricing-strategy.md, configurar el portal de cliente, webhook y claves de test, y guardar los valores en .env.local y secrets. No muestres secretos en el chat.
```

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 5b — cobro self-serve, trial y planes. Leé pricing-strategy.md y el PRD §7.4/§8. Objetivo: trial de 14 días sin tarjeta como estado propio con límites de Pro visibles y sin auto-cobro; planes Indie (USD 19/mes, anual 190/año, 1 dev/1 repo privado, 5 validaciones/mes, 30 días historial), Pro (USD 29/dev activo/mes, anual 24/dev/mes, todos los repos seleccionados, 30 validaciones/mes por org, 90 días), Team (USD 49/dev/mes, anual 41/dev/mes, 150 validaciones/mes, 12 meses retención, soporte prioritario por email, acceso anticipado), Repo (USD 59/repo/mes, anual 49/repo/mes, hasta 5 devs, 30 validaciones/mes por repo, devs extra USD 29/dev/mes); sin mínimo de asientos; anual 2 meses de descuento; Stripe Checkout + portal; cupos visibles en dashboard y comentario; upgrades en contexto; recomendación y resumen de valor al finalizar el trial; cuota de Fix PR/IA según ADR (default 10 Fix PR/mes/repo, IA consume 1 validación, plantillas no consumen cupo IA). Fuera: Launch Pack, Plan Agencia, GitHub Marketplace billing, planes custom, overage automático. Usá GLOSSARY.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-5b-cobro/spec.md.
```

```text
/architect Diseñá el estado de trial, suscripción, plan, cupos y entitlements: máquina de estados trial → activo → vencido/cancelado, idempotencia de webhooks Stripe, relación cuenta/repo/dev activo, cupo de validaciones y cupo de IA/Fix PR, Chequeo de límites y upgrades en contexto. Guardá el sketch aprobado en .scratch/slice-5b-cobro/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 5b en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-5b-cobro/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-5b-cobro/issues/.
```

**Antes de construir:**

```bash
git tag slice-5b-start
```

**Construcción:** `/implement-spec` con `slice-5b-cobro` (plantilla 7.2). Secuencia exacta: (1) mergear con `billing` apagada; (2) correr `/interrogate` sobre el diff de cobro; (3) corregir blockers y repetir; (4) activar `billing` en staging usando Stripe test; (5) correr `verify`. En producción sigue apagada hasta el gate; nunca cobros reales antes de tiempo.

**Interrogatorio del diff de cobro (con `billing` todavía apagada):**

```text
/interrogate Revisá el diff de la Slice 5b desde slice-5b-start hasta HEAD. Intentá romper: webhooks falsos o repetidos de Stripe, idempotencia, fechas de trial, acceso a plan pago sin pago, cupos negativos o infinitos, cambios de plan sin prorrateo, upgrade forzado de Indie, portal de cliente, manipulación de precios desde el cliente, fugas de datos de pago y carreras de suscripción. Solo reportá hallazgos probados con una corrida real o test.
```

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 5b: onboarding a trial, checkout con tarjeta de prueba, portal de cliente, cupos visibles, upgrade en contexto, recomendación y resumen de valor. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate 8-ene (gate intermedio del sprint):**

- [ ] Cuenta nueva instala → primer hallazgo en sesión (5a) E2E.
- [ ] Trial de 14 días sin tarjeta; límites Pro visibles; sin auto-cobro.
- [ ] Checkout con tarjeta de prueba, portal de cliente, upgrade Indie→Pro y Pro→Team funcionan en Stripe test.
- [ ] Cupos visibles y respetados; resumen de valor al finalizar el trial.
- [ ] `verify` E2E verde en staging.
- [ ] Si algo de esto está rojo, **no se llega al 15 con todo**: seguir en el colchón hasta 5-feb/9-feb sin recortar V1 ni activar cobros reales antes de tiempo.

### 8.7 Slice 6 — Escáner público y local

- **Slug:** `slice-6-escaner`
- **Fechas:** 9–11 ene.
- **Objetivo:** `/scan`: pegar URL de PR público de GitHub, reglas deterministas leen el diff público, devuelve 1 hallazgo real destacado (o señal, “sin hallazgos” o “inconcluso” con motivo) con evidencia, explicación llana, impacto, fix copiable, títulos reales restantes bloqueados y CTA contextual. PR privado o inexistente: estado “privado o no existe” con tres salidas: (1) primaria, analizar diff en el navegador; (2) secundaria, instalar App con trial 14 días; (3) más adelante, escaneo autenticado (no V1). `/scan/local`: pegar diff (`gh pr diff <n>`, URL `.diff` o `git diff`), reglas 100 % en el cliente, sin registro, sin enviar código por red; mismo resultado acotado que reglas v0; CTA a instalar. Reporte compartido enmascarado con `noindex` y TTL. Sin LLM, sin guardar código, solo datos públicos o propios.
- **Fuera:** Spec 03 (vista previa del comentario real, copiar comentario, probar fix en navegador), escaneo autenticado de URL privada, más reglas/lenguajes, historial con cuenta.
- **Driver:** `/implement-spec`; arquitectura obligatoria.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 6 — escáner público y local. Objetivo: /scan con URL de PR público (reglas deterministas, 1 hallazgo destacado o señal/sin hallazgos/inconcluso con motivo, evidencia, explicación llana, impacto, fix copiable, títulos reales restantes bloqueados, CTA contextual); estado privado/no existe con tres salidas, siendo la primaria analizar el diff en el navegador y la secundaria instalar la App con trial, y la tercera (escaneo autenticado) fuera de V1; /scan/local con diff pegado, reglas 100 % en el navegador, sin registro y sin enviar código por red, mismo resultado acotado; reporte compartido enmascarado con noindex y TTL; sin LLM ni guardado de código. Reusar el motor de reglas de Slice 1. Fuera: Spec 03, escaneo autenticado de URL privada, más lenguajes/reglas, historial con cuenta. Usá GLOSSARY.md y ADRs. Mostrame seams y confirmalos antes de publicar en .scratch/slice-6-escaner/spec.md.
```

```text
/architect Diseñá el núcleo de reglas compartido cliente/servidor para el escáner (isomorfo, sin código del servidor en el bundle cliente), el parser de diff acotado, los estados de /scan y /scan/local, el reporte enmascarado y el token compartido con TTL/noindex, y la reutilización del mismo motor de reglas de Slice 1. Guardá el sketch aprobado en .scratch/slice-6-escaner/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice 6 en tickets verticales de una sesión con Blocked by, referenciando .scratch/slice-6-escaner/architecture.md como contexto. Mostrame la lista antes de publicar en .scratch/slice-6-escaner/issues/.
```

**Construcción:** `/implement-spec` con `slice-6-escaner` (plantilla 7.2); flag `scanner` apagada por defecto en prod.

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 6: /scan con PR público, estado privado con salidas, /scan/local sin red con el diff y reporte enmascarado. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate 11-ene:**

- [ ] `/scan` con PR público real devuelve un hallazgo con evidencia, explicación, impacto, fix copiable y CTA; o estado honesto con motivo.
- [ ] PR privado/inexistente muestra el estado y las salidas correctas; la primaria es analizar en el navegador.
- [ ] `/scan/local` funciona 100 % en el navegador; una prueba de red demuestra que el diff no sale del dispositivo.
- [ ] Reporte compartido enmascarado con `noindex` y TTL; sin guardar código.
- [ ] `verify` E2E verde en staging.

### 8.8 Slice 7 — Lanzamiento V1: páginas, free OSS beta, evidencia y analítica

- **Slug:** `slice-7-lanzamiento`
- **Fechas:** 12–13 ene (el contenido puede arrancar el 9-ene en un worktree aparte si los archivos son disjuntos; no bloquea Slice 6).
- **Objetivo:**
  - 6 páginas de decisión públicas: 2 recetas + 4 comparativas honestas, enlazadas desde home/Trust Center y hacia `/scan` y trial; una receta para builders independientes con ingresos; medir visitante→escaneo/signup; sin pSEO masivo.
  - `llms.txt` como higiene.
  - Textos/listings para GitHub Marketplace (gratuito), G2, Capterra, TrustRadius, AlternativeTo y SaaSHub (la publicación manual en cada plataforma puede hacerla una persona; el entregable de la app es el contenido y los enlaces).
  - Free OSS/público en beta cerrada: 1 repo por maintainer/org, ≤50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge “Scanned by Kobudo Security”; allowlist configurable. Event credits: 14 días de Pro + 25 validaciones, 2–3 eventos/trimestre, topados. Sin free privado permanente.
  - Plantilla de página de evidencia por cliente para 5 design partners (formato concierge, manual; no es certificación SOC 2/ISO; no productizada).
  - Analítica: eventos `scan_page_view` → `scan_valid` → `signup` → `app_install` → `first_finding` → `first_fix` → `pql` → `paid`; atribución con `ref=scan&scan_id=`, UTM, `ref=partner`, `ref=creator`, `ref=agent`, `ref=indie`, self-reported “¿cómo nos conociste?”; sin PII. PQL = repo activo + primer PR revisado + primer fix aplicado + ≥2 devs activos.
- **Fuera:** 10–20 comparativas + 5–10 recetas al día 90; Product Hunt/Show HN (después de ≥100 instalaciones activas); programa partner/creator; Launch Pack; paid/outbound/ABM; pSEO masivo.
- **Driver:** `/implement-spec`; arquitectura no obligatoria salvo que aparezca una forma nueva (config de allowlist/eventos); si se corre, guardar `architecture.md`.

**Chat de planificación (nuevo):**

```text
/to-spec Spec de la Slice 7 — lanzamiento V1. Objetivo: 6 páginas de decisión (2 recetas + 4 comparativas honestas, una receta para builders indie con ingresos) enlazadas a /scan y trial; llms.txt; textos para listings GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo y SaaSHub; free OSS beta cerrada con allowlist (1 repo por maintainer/org, ≤50 PRs/mes, reglas deterministas, sin validaciones, opt-in, badge "Scanned by Kobudo Security") y event credits (14 días Pro + 25 validaciones, 2–3 eventos/trimestre); plantilla de página de evidencia concierge para 5 design partners; analítica PostHog del embudo scan_page_view → scan_valid → signup → app_install → first_finding → first_fix → pql → paid con refs scan/scan_id, UTM, partner, creator, agent, indie y self-reported, sin PII. Fuera: 10–20 comparativas/5–10 recetas al día 90, Product Hunt/Show HN, partner/creator, Launch Pack, paid/outbound/ABM, pSEO masivo. Usá PRD, pricing-strategy.md, gtm-plan.md y GLOSSARY.md/ADRs. Mostrame seams si aplica y confirmalos antes de publicar en .scratch/slice-7-lanzamiento/spec.md.
```

```text
/to-tickets Partí la spec de la Slice 7 en tickets verticales de una sesión con Blocked by. Publicá en .scratch/slice-7-lanzamiento/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `slice-7-lanzamiento` (plantilla 7.2, sin línea de arquitectura si no existe).

**Verificación:**

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice 7: páginas de decisión y enlaces, free OSS allowlist/badge, eventos del embudo y atribución. Después corré verify contra staging y mostrame evidencia y fallos.
```

**Gate 13-ene:**

- [ ] 6 páginas publicadas, honestas, enlazadas a `/scan` y trial; sin claims no soportados.
- [ ] `llms.txt` y textos de listings listos.
- [ ] Free OSS allowlist + badge funcionando en un repo de prueba; sin validaciones ni free privado.
- [ ] Eventos del embudo visibles en PostHog con refs; sin PII.
- [ ] Plantilla de evidencia concierge lista para los 5 design partners.
- [ ] `verify` E2E verde en staging.

### 8.9 Hardening y cierre (14–15 ene)

- **Slug:** `hardening`
- **Objetivo:** corpus de PRs sembrados (aceptación, regresiones, falsos positivos, inyección), medición de FP, revisión final, flags/kill switches, deploy a producción con flags apagadas y solo repo(s) de prueba habilitados, `verify` completa contra staging/producción de prueba; dejar evidencia y tablero actualizado.
- **Driver:** `/implement-spec` para tickets de hardening; `/interrogate` solo si hubo cambios de riesgo desde la última revisión; `/code-review` ya viene dentro de implement-spec.

**Chat de planificación corto (nuevo):**

```text
/to-spec Spec de hardening y cierre de la V1. Objetivo: corpus de PRs sembrados que cubra aceptación, regresiones, falsos positivos e inyección; medición de FP; revisión final de flags y kill switches; deploy a producción con fix_pr, fix_pr_llm, billing y scanner apagados; habilitación solo en repo(s) de prueba; verificación E2E completa; checklist de la V1 del PRD §8. Fuera: features nuevas y expansiones. Publicá .scratch/hardening/spec.md.
```

```text
/to-tickets Partí la spec de hardening en tickets verticales de una sesión con Blocked by. Publicá en .scratch/hardening/issues/ después de mostrarme la lista para aprobar.
```

**Construcción:** `/implement-spec` con `.scratch/hardening/spec.md` y tickets. Si hubo cambios en caminos sensibles (Fix PR, IA, cobro), corré `/interrogate` del diff desde el tag de la slice correspondiente o desde el inicio de hardening, según corresponda.

**Verificación final:**

```text
/maintain-verification-skill Actualizá la skill verify con el mapa completo de la V1 y corré verify E2E contra staging y contra el entorno de producción de prueba, con todas las flags apagadas salvo en el repo de prueba. Capturá evidencia en verification/evidence/hardening/ y listá cualquier fallo.
```

**Gate 15-ene (V1 feature-complete):**

- [ ] Todos los gates de Slice 1 a 7 verdes.
- [ ] Corpus de PRs sembrados, FP e inyección pasan; no hay falsos “Fix verificado”.
- [ ] Flags apagadas por defecto en producción; repo de prueba habilitado; kill switches probados.
- [ ] `verify` E2E completo deja evidencia.
- [ ] Checklist de la V1 (Apéndice B) completa o con blockers explícitos y plan de cierre en el colchón.
- [ ] `.scratch/SPRINT.md` actualizado.

Si el 15-ene algo no está verde: **no se declara V1 completa**. Se sigue en el colchón 16-ene–5-feb. No se recorta alcance sin decisión explícita.

### 8.10 Colchón, pilotos, Gate 30, go/no-go y lanzamiento (16 ene–9 feb)

- **16 ene–3 feb:** pilotos con repos de prueba reales y 5 design partners; corregir FP y bugs con tickets (usar `/to-spec` corto + `/to-tickets` + `/implement-spec`, o `/poteto-mode` si toca Fix PR/cobro); afinar onboarding, evidencia concierge, free OSS beta, métricas y copy; mantener `verify` verde.
- **3-feb:** Gate 30 (revisión de métricas/estado).
- **5-feb:** go/no-go.
- **9-feb:** lanzamiento público.
- **Cierre:** corré `/retro` en la sesión de cierre para mejorar el entorno (AGENTS.md, checks, estándares, verify skill). Opcional pstack: `/reflect`.

---

## 9. Calendario completo

| Fecha | Qué hacer | Sesiones / comandos | Evidencia / gate |
|---|---|---|---|
| **Lun 21-dic** | Repo, `.gitignore`, `SPRINT.md`; planificar Slice 1; wizard cuentas base | Paso 0; Chat A: `/grill-with-docs` → `/to-spec` → `/architect` → `/to-tickets`; Chat B: `/wizard` | Archivos de planificación commiteados; cuentas y secrets listos |
| **Mar 22–Jue 24-dic** | Construir y verificar Slice 1 | Chat C: `/implement-spec`; merge a main; Chat D: `/create-verification-skill` + `verify` | PR sembrado con comentario + Check; push que corrige resuelve; verify E2E |
| **Vie 25–Dom 27-dic** | Slice 2 | Chat planificación (`/to-spec` → `/architect` → `/to-tickets`); Chat build `/implement-spec`; `/maintain-verification-skill` + `verify` | Hallazgo contextual; sin FP en patrón seguro; feedback suprime repetición; verify |
| **Lun 28–Jue 31-dic** | Slice 3 | Planificación; `git tag slice-3-start`; chat por ticket con `/poteto-mode`; `/interrogate`; `/maintain-verification-skill` + `verify` | Fix PR base E2E; sin escritura fuera de allowlist; interrogate sin blockers; flag `fix_pr` |
| **Vie 1–Lun 4-ene** | Slice 4 | Planificación; `git tag slice-4-start`; chat por ticket con `/poteto-mode`; `/interrogate` + inyección; verify | Fix PR IA E2E; verificación estática; 0 falsos “Fix verificado”; `fix_pr_llm` |
| **Mar 5–Mié 6-ene** | Slice 5a | Planificación; `/implement-spec`; `/maintain-verification-skill` + verify | Onboarding mínimo, permisos, Trust Center básico, primer hallazgo en sesión |
| **Mié 6–Vie 8-ene** | Slice 5b | `/wizard` Stripe; planificación con `/architect`; `git tag slice-5b-start`; `/implement-spec`; `/interrogate`; verify | Checkout/portal/cupos/upgrades test; **Gate 8-ene** |
| **Sáb 9–Lun 11-ene** | Slice 6 | Planificación; `/architect`; `/implement-spec`; `/maintain-verification-skill` + verify | `/scan` + `/scan/local`; sin red en local; reporte enmascarado; **Gate 11** |
| **Sáb 9–Mar 12–13-ene** | Slice 7 (contenido puede arrancar el 9 en worktree aparte) | Planificación; `/implement-spec`; `/maintain-verification-skill` + verify | 6 páginas, free OSS, eventos, evidencia; **Gate 13** |
| **Mié 14–Jue 15-ene** | Hardening y cierre | Planificación corta; `/implement-spec`; `/interrogate` si aplica; verify final | Flags apagadas en prod, repo de prueba, checklist V1; **Gate 15-ene** |
| **Vie 16-ene–Mié 3-feb** | Colchón, pilotos, FP, free OSS, evidencia, métricas | Tickets de fix con el ciclo estándar; verify recurrente | **Gate 30: 3-feb** |
| **Vie 5-feb** | Go/no-go | Revisión de checklist y métricas | Decisión go / mover / no-go |
| **Mar 9-feb** | Lanzamiento público | Runbook de lanzamiento | Lanzamiento |

---

## 10. Decisiones que el grill debe cerrar y defaults

Si el grill no decide algo, se usa el default y se registra en ADR. No se deja abierto.

| Decisión | Default si no hay razón fuerte | Dónde queda |
|---|---|---|
| Stack | TypeScript + Next.js + Postgres gestionado + Vercel + Stripe + GitHub App + LLM con salida estructurada | `docs/adr/0001-...md` |
| Lenguaje y reglas iniciales | TypeScript/JavaScript; 2–3 reglas de alta señal, cobertura acotada | `spec.md` Slice 1 + ADR si aplica |
| Proveedor LLM | Uno con retención cero/no entrenamiento, salida estructurada y tope de gasto; sin código retenido | ADR |
| Permisos GitHub App | App única con permisos de `06-fix-pr-v1.md`; escritura limitada por código a `kobudo/fix/...` y solo con POST confirmado | ADR + spec Slice 3 |
| Límites Fix PR/IA | Máx. 5 hallazgos por Fix PR; 1 PR abierto por PR original; 10 Fix PR/mes/repo; cada Fix PR con IA consume 1 validación; plantillas no consumen cupo de IA | ADR + specs Slice 3/4/5b |
| Trial y planes | 14 días sin tarjeta con límites Pro; Indie/Pro/Team/Repo con precios y cupos del PRD y `pricing-strategy.md` | ADR + spec Slice 5b |
| Free OSS beta y eventos | Allowlist 1 repo/maintainer/org, ≤50 PRs/mes, solo reglas deterministas, sin validaciones, opt-in, badge; event credits 14 días Pro + 25 validaciones, 2–3/trimestre | spec Slice 7 |
| Escáner | Mismo motor de reglas; `/scan/local` 100 % cliente; sin LLM; sin guardar código | spec Slice 6 |
| Fecha de entrega | Meta agresiva 15-ene en staging/privado; lanzamiento público 9-feb; colchón 16-ene–5-feb | `SPRINT.md` y ADR de planificación |

---

## 11. Gates y criterios de aceptación de la V1

### 11.1 Gate genérico de cada slice

- [ ] `spec.md` existe y fue aprobada.
- [ ] `architecture.md` existe si la slice lo requería; el código respeta el sketch o las desviaciones fueron aprobadas y registradas.
- [ ] Todos los tickets están cerrados y verificados.
- [ ] `/code-review` no tiene hallazgos graves abiertos.
- [ ] La rama está integrada a `main` y staging desplegado.
- [ ] `verify` E2E verde contra staging, con evidencia en `verification/evidence/<slug>/`.
- [ ] Flags correspondientes apagadas por defecto en producción; si se probó en staging, con configuración de test.
- [ ] No hay secretos commiteados.
- [ ] `.scratch/SPRINT.md` actualizado.

### 11.2 Gate 8-ene (intermedio)

- [ ] Slice 1–4 E2E en staging (núcleo, inteligencia, Fix PR base, Fix PR IA).
- [ ] Onboarding mínimo (5a) y flujo trial → checkout test → portal → upgrade (5b) E2E.
- [ ] Si rojo: seguir en el colchón hasta 5-feb/9-feb; no activar escritura/cobro real sin gate.

### 11.3 Gate 15-ene (V1 feature-complete en staging/privado)

- [ ] Todos los gates de Slice 1–7 verdes.
- [ ] Hardening completo: corpus, FP, inyección, flags/kill switches, prod con flags apagadas y repo de prueba habilitado.
- [ ] Checklist del Apéndice B completa o con blockers explícitos en el colchón.
- [ ] `verify` completo con evidencia.

### 11.4 Gate 30 / go-no-go

- [ ] Métricas base del embudo registradas.
- [ ] Sin blockers de seguridad/permisos/cobro.
- [ ] Evidencia de pilotos/design partners y FP revisada.
- [ ] Decisión go / mover / no-go documentada.

---

## 12. Rutina diaria, git y manejo de bloqueos

### 12.1 Rutina de un día de 9–10 h

1. **Inicio (10 min):** abrí `.scratch/SPRINT.md`; mirá qué slice está activa y qué gate sigue; `git status` limpio; leé el blocker anotado ayer.
2. **Bloque 1 (4–5 h):** avanzá la slice activa (planificación o construcción). No abras otra slice del núcleo.
3. **Bloque 2 (4–5 h):** probá como usuario, corré `verify`, leé el resumen de `/code-review` o `/interrogate`, arreglá bloqueantes, mirá evidencia.
4. **Cierre (15 min):** commit de lo que quedó verde; actualizar `.scratch/SPRINT.md`; anotar blocker para mañana; si terminó la fase, `/clear`.

### 12.2 Reglas de git

- Un commit por hito de planificación y por slice cerrada como mínimo.
- Mensajes claros: `docs(slice-1): ...`, `feat(slice-1): ...`, `fix(slice-2): ...`.
- `/implement-spec` trabaja en una rama de integración; mergeá a `main` cuando el resumen esté verde.
- En Slices 3 y 4, `git tag slice-3-start` / `slice-4-start` antes del primer ticket; en Slice 5b, `slice-5b-start`. Esos tags son el punto fijo para `/interrogate`.
- Nunca commitees `.env.local` ni secretos. Sí podés commitear `.env.example` sin valores reales.

### 12.3 Cuando algo falla

| Síntoma | Qué hacer |
|---|---|
| `verify` rojo | No des el gate. Pasá el fallo exacto al chat de construcción o abrí ticket de fix; arreglá la causa; repetí `verify`. |
| `/code-review` con hallazgo grave | No mergees; pedile al agente que lo corrija y vuelva a correr la revisión. |
| `/interrogate` con blocker | No actives el flag ni cierres la slice; corregí y repetí `/interrogate` sobre el diff actualizado. |
| Bug que no se resuelve con el flujo normal | Abrí un chat con `/diagnosing-bugs` y el repro exacto; después volvé al ciclo. |
| No entendés una pregunta o decisión | “Explicame en una frase qué cambia para el usuario, cuál es la opción recomendada y qué se pierde con la otra.” |
| Un agente propone agregar algo fuera de V1 | Decí que no; si insiste, recordale la sección 2.2 y el PRD. |
| La sesión de planificación se llenó antes de terminar | `/compact` en un límite de fase con instrucción “conservá decisiones, rutas de archivos y tickets pendientes”; si los archivos ya existen, es mejor chat nuevo. |
| El wizard/bash falla en Windows | Corré el script en Git Bash o WSL; si persiste, pedile al agente que lo corrija y regenere. |
| Se acaba el tiempo de una slice | No recortes la V1 ni saltees seguridad; mové el cierre al colchón 16-ene–5-feb y avisá en `SPRINT.md`. |
| El 15-ene no está todo verde | No declares V1 completa; usá el colchón. El lanzamiento público es 9-feb y el go/no-go 5-feb. |

---

## 13. Prohibiciones y errores comunes

- **No** usar `/wayfinder`: el PRD ya define el rumbo; solo agregaría días de planificación.
- **No** usar `/poteto-mode` en Slices 1, 2, 5a, 5b, 6 o 7 (salvo un ticket puntual si el agente lo justifica y vos lo aprobás); el driver normal es `/implement-spec`.
- **No** usar `/implement-spec` en los tickets de Slice 3 y 4; ahí el driver es `/poteto-mode` por ticket.
- **No** correr los dos drivers en la misma slice.
- **No** hacer `/compact` para pasar de planificación a construcción; se usa chat nuevo o `/clear`.
- **No** confiar en que `/architect` se guardó solo: pedir `.scratch/<slug>/architecture.md` y verificar que exista.
- **No** ejecutar `/implement-spec` sin pasarle la ruta de `architecture.md` y sin el puntero dentro de la spec/tickets.
- **No** crear una ADR por cada detalle: solo decisiones durables o difíciles de revertir. No se borran ADRs viejas; se reemplazan.
- **No** activar `fix_pr`, `fix_pr_llm`, `billing` o `scanner` en producción antes de su gate.
- **No** hacer merge automático, push a `main` o a la rama del autor, ni escribir sin POST de confirmación.
- **No** ejecutar código del repo analizado, ni tests/build del repo en el Fix PR V1.
- **No** guardar código del cliente en logs, prompts persistidos o analítica; sin PII en eventos.
- **No** usar LLM en `/scan` o `/scan/local`; reglas deterministas y en local todo en el navegador.
- **No** construir Spec 02, 03, 04, 07, 08, 09 ni expansiones.
- **No** publicar métricas de precisión, VDP, plan de incidentes ni Founding Benchmark (son expansión 7).
- **No** hacer pSEO masivo, paid ads, outbound, ABM, partner/creator, Launch Pack.
- **No** pegar secretos en el chat.
- **No** llamar “V1 completa” a una slice parcial ni a un staging con flags apagadas si faltan flujos del Apéndice B.

---

## 14. Apéndice A — Plantillas de prompts

### A.1 Planificación de una slice normal (chat nuevo)

```text
/to-spec Spec de la Slice N — <nombre>. Objetivo: <objetivo>. Fuentes: <docs>. Incluí: <requisitos clave>. Fuera: <fuera de alcance>. Usá GLOSSARY.md y docs/adr/. Mostrame los seams y confirmalos antes de publicar en .scratch/<slug>/spec.md.
```

```text
/architect Diseñá la forma de la Slice N — <nombre>: <tipos/módulos/seams>. Dame dos formas, elegí una y explicá el porqué. Guardá el sketch aprobado en .scratch/<slug>/architecture.md. No implementes código.
```

```text
/to-tickets Partí la spec de la Slice N en tickets verticales de una sesión con Blocked by, referenciando .scratch/<slug>/architecture.md como contexto. Publicá en .scratch/<slug>/issues/ después de mostrarme la lista para aprobar.
```

### A.2 Construcción normal (chat nuevo)

```text
/implement-spec Implementá la Slice N completa usando:
- spec: .scratch/<slug>/spec.md
- arquitectura: .scratch/<slug>/architecture.md (si existe; contrato de diseño; si algo debe desviarse, reportalo antes de cambiarla)
- tickets: .scratch/<slug>/issues/

Leé GLOSSARY.md y docs/adr/. No agregues alcance fuera de la spec. Al terminar, mostrame tickets cerrados, resultado de /code-review, tests y cómo se despliega a staging.
```

### A.3 Ticket sensible (chat nuevo por ticket, Slices 3 y 4)

```text
/poteto-mode Implementá solo el ticket .scratch/<slug>/issues/NN-slug.md. Contexto: spec .scratch/<slug>/spec.md, arquitectura .scratch/<slug>/architecture.md, GLOSSARY.md y docs/adr/. Check de done: los criterios del ticket y su verificación. No toques otros tickets. Si necesitás desviarte de la arquitectura, reportalo antes de cambiarla. Mostrame qué construiste, qué elegiste y por qué, y la evidencia de verificación.
```

### A.4 Actualizar y correr verificación

```text
/maintain-verification-skill Actualizá la skill verify y su mapa de features para la Slice N: <features nuevas>. No debilites los journeys existentes. Después corré verify contra staging y mostrame la evidencia y cualquier fallo.
```

### A.5 Wizard de cuentas base (hoy)

```text
/wizard Usá las decisiones de GLOSSARY.md y docs/adr/ para guiarme a dejar listas las cuentas de staging de la V1: GitHub App única de staging con los permisos indicados en 06-fix-pr-v1.md, repo de prueba con PRs sembrados (uno con vulnerabilidad resoluble por plantilla, uno contextual y uno limpio), hosting, Postgres gestionado, API key del LLM con retención cero y tope de gasto, y dominio si ya lo tengo. Abrí cada URL, decime qué clic hacer y qué copiar, guardá los valores en .env.local y en los secrets de GitHub, y no muestres secretos en el chat. Dejame un resumen de qué quedó configurado y qué falta.
```

### A.6 Wizard de Stripe (antes de Slice 5b)

```text
/wizard Vamos a preparar Stripe en modo test para la Slice 5b de Kobudo. Guiame para crear productos y precios Indie, Pro, Team y Repo en mensual y anual según PRD y pricing-strategy.md, configurar el portal de cliente, webhook y claves de test, y guardar los valores en .env.local y secrets. No muestres secretos en el chat.
```

---

## 15. Apéndice B — Checklist de la V1 completa

Usar en el Gate 15-ene y en el go/no-go del 5-feb. Cada ítem debe tener evidencia (archivo, captura, log, URL de staging).

### Producto y GitHub

- [ ] GitHub es la única integración; App única con permisos de `06-fix-pr-v1.md`.
- [ ] Instalación sobre uno o varios repos; opción “Only select repositories” explicada en la pantalla de permisos.
- [ ] PR abierto o actualizado dispara revisión automática en repos autorizados.
- [ ] Un solo comentario agregado por PR; sin pared de comentarios.
- [ ] Hallazgos con ubicación, severidad orientativa, explicación llana, impacto y evidencia colapsable.
- [ ] Comentario breve y honesto cuando no hay hallazgos o estado “inconcluso” con motivo.
- [ ] Cobertura acotada a un lenguaje y clases priorizadas, declarada en Trust Center.
- [ ] Re-chequeo en cada push; resolución de lo corregido; no repite ni reabre; no comenta código sanitizado fuera del diff.
- [ ] Feedback “Esto no es un problema” con motivo y “Explicame más simple”; suprime repeticiones del mismo repo/patrón; alimenta precisión sin exponer código.
- [ ] Validación selectiva cuando es viable.

### Fix PR

- [ ] Tarjeta de fix con acciones ordenadas según disponibilidad (`Abrir PR de fix` / `Abrir PR con los N fixes`, `Apply suggestion`, `Copiar fix`); nunca muestra acciones no disponibles.
- [ ] Fix PR en 1 clic: plantillas deterministas como fast path + path IA con contexto acotado y salida estructurada.
- [ ] Confirmación por POST autenticado en página propia; authz + CSRF; nunca escritura por GET.
- [ ] Rama `kobudo/fix/<pr>-<batch>` desde el head del PR original; PR draft contra la rama head; mismo repo.
- [ ] Sin merge automático, sin push a `main` ni a la rama del autor, sin escribir sin clic.
- [ ] Forks, ramas protegidas, parches que no aplican o verificaciones fallidas caen a `Apply suggestion`/copiar fix.
- [ ] Verificación estática en copia efímera aislada (sin red ni secretos, sin ejecutar código del repo, sin tests/build del repo): el hallazgo desaparece y no aparecen hallazgos nuevos; re-análisis contextual si corresponde; políticas de diff.
- [ ] Máximo 5 hallazgos por Fix PR; máximo 1 PR de fix abierto por PR original; cupo de IA/Fix PR aplicado.
- [ ] “Fix verificado” solo tras re-chequeo real; 0 falsos “Fix verificado”.
- [ ] Flags `fix_pr` y `fix_pr_llm` con kill switch; apagadas por defecto en prod.

### Onboarding, confianza, cobro y escáner

- [ ] Pantalla de permisos y privacidad antes de instalar: qué se lee, qué se escribe, retención, un repo, sin ejecutar código, sin guardar código, sin merge.
- [ ] Onboarding mínimo: repo sugerido + escaneo de hasta 3 PRs recientes (≤90 días) sin comentar históricos + primer hallazgo en la misma sesión + checklist visible.
- [ ] Trust Center básico: permisos, retención, DPA, subencargados, cobertura, límites, PR como dato; sin métricas públicas, VDP ni plan de incidentes.
- [ ] `/scan` y `/scan/local` con estados honestos, reporte enmascarado `noindex` + TTL, sin LLM, sin guardar código, local 100 % cliente.
- [ ] Estado privado/inexistente con las 3 salidas correctas (primaria navegador, secundaria instalar App, tercera fuera de V1).
- [ ] Trial 14 días sin tarjeta con límites Pro visibles y sin auto-cobro.
- [ ] Planes Indie, Pro, Team y Repo con precios, cupos, retenciones y upgrades del PRD; anual con 2 meses de descuento; sin mínimo de asientos.
- [ ] Stripe Checkout + portal de cliente + cupos visibles en dashboard y comentario + CTA de upgrade en contexto.
- [ ] Recomendación de plan y resumen de valor al finalizar el trial.
- [ ] Free OSS beta con allowlist, límites, opt-in, badge y sin validaciones; event credits topados; sin free privado permanente.
- [ ] Página de evidencia concierge para 5 design partners (manual, sin promesa SOC 2/ISO).

### Lanzamiento y operación

- [ ] 6 páginas de decisión (2 recetas + 4 comparativas) enlazadas a `/scan` y trial; sin pSEO masivo.
- [ ] `llms.txt`; textos de listings listos; GitHub Marketplace gratuito, G2, Capterra, TrustRadius, AlternativeTo, SaaSHub.
- [ ] Analítica del embudo con refs y sin PII; PQL definido.
- [ ] Flags apagadas en prod, repo de prueba habilitado, kill switches probados.
- [ ] `verify` E2E completo con evidencia; corpus de FP e inyección pasando.
- [ ] Gate 30 (3-feb) y go/no-go (5-feb) documentados; lanzamiento 9-feb.
- [ ] `/retro` realizado y mejoras de entorno aplicadas.

---

## 16. Apéndice C — Chuleta de comandos

| Quiero… | Comando | Notas |
|---|---|---|
| Cerrar decisiones y escribir GLOSSARY/ADRs | `/grill-with-docs` | Solo hoy; timebox 60 min |
| Escribir la spec de la slice | `/to-spec` | Chat de planificación |
| Dibujar y guardar la arquitectura | `/architect` | Pedir siempre `.scratch/<slug>/architecture.md` |
| Partir en tickets | `/to-tickets` | Después de arquitectura |
| Construir slice normal | `/implement-spec` | Pasar spec + architecture + tickets |
| Construir ticket sensible (Slice 3/4) | `/poteto-mode` | Un chat por ticket |
| Romper el diff a propósito | `/interrogate` | Slices 3, 4, 5b y hardening |
| Configurar cuentas (humano) | `/wizard` | Hoy y antes de Slice 5b |
| Crear el robot probador | `/create-verification-skill` | Una vez, tras Slice 1 |
| Actualizar el robot probador | `/maintain-verification-skill` | Cada slice desde la 2 |
| Correr el robot probador | `verify` | En cada gate, contra staging |
| Diagnosticar bug terco | `/diagnosing-bugs` | Cuando el flujo normal no alcanza |
| Cerrar el sprint | `/retro` | 15-ene y/o post-lanzamiento |
| Limpiar contexto | `/clear` | Entre fases ya guardadas |
| Resumir contexto largo | `/compact` | Solo límite de fase, nunca para pasar a build |

---

**Fin del documento.** Si algo no está claro, no avances con una suposición: preguntá “¿qué archivo lo define y cuál es la opción recomendada?” y actualizá este documento si hace falta.
