# GitHub App única, permisos y camino de escritura

V1 usa una sola instalación para revisar, comentar, publicar Checks y abrir Fix PRs. El permiso de escritura desde el install exige límites duros en código y un flujo de confirmación humana.

## Decisión

- Una sola GitHub App con exactamente `contents: write`, `pull_requests: write`, `checks: write` y `metadata: read`. Sin `issues: write`, sin reacciones y sin slash commands.
- `pull_requests: write` cubre el comentario único del PR y la apertura del PR draft.
- Login de usuarios con la autorización de usuario de la misma GitHub App, según ADR-0003.
- Toda escritura (Fix PR y feedback) ocurre solo por POST autenticado en página propia, con CSRF/token de un solo uso y chequeo de permisos. Los enlaces del comentario nunca escriben por GET.
- Fix PR: solo para usuarios con permiso de escritura en el repo. Rama `kobudo/fix/<pr>-<batch>` desde el head del PR original; PR draft contra la rama head del PR original, mismo repo. Prohibido merge, approve, force-push, push a `main` o a la rama del autor y actualizar refs fuera de `refs/heads/kobudo/fix/...`.
- Forks, ramas protegidas, parches que no aplican o verificaciones fallidas caen a `Apply suggestion` / `Copiar fix`.
- En V1 el Check muestra estado, resumen y enlace; no expone JSON para agentes. La tarjeta de fix solo ofrece `Abrir PR de fix` / `Abrir PR con los N fixes`, `Apply suggestion` y `Copiar fix`.

## Considered Options

- Agregar `issues: write` o permisos de reacciones: descartados; el comentario del PR y el feedback viven en páginas propias.
- Check JSON para agentes y botón “Copiar instrucción para mi agente”: fuera de V1 (Spec 07/E-Fix, expansión 3).
- Write opt-in con segunda App: descartado en la definición de V1.

## Consequences

Los límites de escritura son una allowlist de refs y operaciones verificada por tests. Cada escritura deja auditoría de usuario, ref/PR, resultado y timestamp sin guardar código. Apagar `fix_pr` o su kill switch deja todo el flujo de lectura, comentario y fallback disponible.
