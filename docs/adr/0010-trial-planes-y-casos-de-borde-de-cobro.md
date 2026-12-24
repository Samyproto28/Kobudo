# Trial, planes y casos de borde de cobro

V1 vende Indie, Pro, Team y Repo self-serve con trial sin tarjeta y Polar como Merchant of Record. Quedan definidos trial, metering por dev y repo activo, impagos, cambios de plan, créditos, Fundadores y el límite de Indie.

## Decisión

### Trial

- Trial de 14 días corridos sin tarjeta; empieza cuando la instalación queda activa y hay al menos un repositorio seleccionado/habilitado, lo que ocurra último. No se pausa por falta de uso.
- Un único trial por cuenta de GitHub: organización si la instalación es de organización, usuario si es personal. No se reinicia al desinstalar/reinstalar, al cancelar un plan ni por reinstalar en la misma cuenta. Una cuenta con plan pago activo, que ya usó trial o que tuvo plan pago no tiene trial nuevo.
- Límites durante el trial: todos los repos seleccionados, hasta 30 validaciones, hasta 10 Fix PR por repo durante los 14 días, retención 90 días y máximo 5 hallazgos por Fix PR. Fix PR solo para el mismo repositorio (forks fuera de V1, expansión 2) y siempre con confirmación humana por clic en V1 (sin auto-fix sin clic; opt-in automático = expansión 2). Si contrata durante el trial, el trial termina y empieza el ciclo pago con sus cupos.
- Al vencer sin contratar no hay auto-cobro: se pausan reviews y el dashboard queda read-only con recomendación (Indie si 1 repo/1 dev; si no Pro/Repo/Team) y resumen de valor automático. Puede contratar después y reanudar; los datos siguen la ventana de retención.

### Planes y cupos

- Precios y cupos: Indie USD 19/mes (anual USD 190/año): 1 dev activo, 1 repo habilitado, 5 validaciones/mes, 30 días de retención. Pro USD 29/dev activo/mes (anual USD 24): todos los repos seleccionados, 30 validaciones/mes por organización, 90 días. Team USD 49/dev activo/mes (anual USD 41): todo Pro + 150 validaciones/mes, 12 meses, soporte prioritario por email y acceso anticipado. Repo USD 59/repo activo/mes (anual USD 49): todos los PRs del repo, hasta 5 devs activos por repo, 30 validaciones/mes por repo, 90 días; devs adicionales a USD 29/dev/mes. Sin mínimo de asientos; anual con 2 meses de descuento; impuestos vía Polar.
- Los cupos de validaciones y Fix PR y su comportamiento al agotarse se rigen por ADR-0009; al agotar cupo no hay fallback de `Copiar fix`/`Ver fix`/`Apply suggestion`, sino explicación/estado honesto con acción humana y CTA de upgrade. Precios y cupos actuales se mantienen como baseline aprobado y deben re-baselinearse con medición real del costo del agente antes de producción, sin cambiar cifras en este ADR. Fix PR solo del mismo repo, forks fuera de V1 (expansión 2) y sin auto-fix sin clic en V1 (el opt-in automático es expansión 2).

### Medición y facturación de devs y repos activos

- **Planes mensuales:** snapshot de desarrolladores activos distintos (humanos con commits en el repo en los últimos 90 días, sin bots) al inicio de cada ciclo; la cantidad se sincroniza con Polar para el ciclo siguiente, sin prorrateo a mitad de ciclo. Los cambios de cantidad de devs o repos impactan en el ciclo siguiente.
- **Planes anuales:** snapshot de devs activos y repos al inicio del término anual, con precio bloqueado 12 meses. No hay snapshot mensual automático ni conciliación mensual. Si durante el año crecen los devs o repos, se resuelve con un upgrade self-serve de cantidad en Polar, prorrateado por el resto del término; las bajas impactan recién en la renovación.
- **Piso Pro/Team:** se factura como mínimo 1 dev activo mientras el plan esté activo aunque el conteo de 90 días dé 0. Es piso del cálculo, no mínimo de asientos. En Pro/Team un mismo dev cuenta una vez en la cuenta; en Repo los devs activos se cuentan por repo y el precio base ya cubre hasta 5, con adicionales a USD 29/dev/mes.
- **Repo activo en Plan Repo:** cada repo habilitado en la instalación (público o privado) cuenta desde que se habilita, reciba o no PRs en el ciclo; no se cobra solo si hubo PR. En Indie el límite es 1 repo habilitado en total, sea público o privado. El free OSS sigue solo por la beta con allowlist, reglas deterministas y sin features pagas.
- **Upgrades de plan:** self-serve e inmediatos; aplican el cupo nuevo en el período mensual en curso contando el uso ya hecho, sin reiniciar el cupo. Solo trial→pago arranca un ciclo limpio. Downgrades y cancelaciones aplican al final del ciclo pagado; el upgrade se prorratea por Polar. El downgrade purga el exceso de retención en el momento en que se aplica.

### Impagos, cancelación y refunds

- Polar deja la suscripción en `past_due` y reintenta a los 2, 7, 14 y 21 días desde el primer fallo.
- Kobudo aplica una gracia propia de 7 días contados desde `past_due_at` (primer fallo): durante esos 7 días reviews y dashboard siguen activos. Al día 7 sin pago exitoso se pausan reviews y el dashboard queda read-only, aunque Polar siga reintentando. Si un reintento posterior (hasta el día 21) cobra bien, la cuenta se reactiva automáticamente. Si Polar termina revocando la suscripción impaga, queda read-only y los datos siguen su ventana de retención.
- La fuente de verdad es la máquina de estados de Kobudo alimentada por webhooks de Polar y reconciliación periódica, no la gracia de beneficios de Polar. Configurar igual la gracia de beneficios de Polar en 7 días si existe, para que no se contradigan.
- Cancelación y downgrade aplican al final del ciclo pagado; upgrades son inmediatos y prorrateados por Polar. No hay reembolsos automáticos salvo obligación legal o lo que defina Polar como Merchant of Record.

### Créditos, Fundadores e Indie

- Créditos adicionales: en V1 solo CTA de upgrade y crédito manual de soporte caso por caso en la cuenta (ajuste/cortesía), sin SKU, checkout ni pack automático en Polar. Es un recorte explícito de V1; se actualiza PRD/copy.
- Fundadores: descuento/cupón manual en Polar del 50 % por 12 meses para los primeros 10 clientes pagos de Pro/Team/Repo (cuentas u organizaciones, no asientos), no aplica a Indie y no se automatiza.
- Indie: bloqueo duro al detectar segundo repo (no se revisa el repo nuevo; el primario sigue) o segundo committer activo, entendido como humano con commits en el repo en los últimos 90 días excluyendo bots. En este último caso se muestra aviso con CTA de upgrade self-serve a Pro/Repo/Team y se pausan reviews de la cuenta hasta cambiar de plan.
- `billing` nace apagada; staging usa Polar test/sandbox y producción solo la enciende tras el gate. Nunca se cobran pagos reales antes de tiempo.

## Considered Options

- Prorrateo mensual automático en anuales o snapshot mensual: descartado por conciliación y prorrateo mensual innecesarios; solo se prorratean upgrades explícitos de cantidad.
- Facturar USD 0 en Pro/Team sin devs activos: descartado; piso de 1 dev activo.
- Contar repos públicos gratis en Plan Repo o Indie: descartado; se evita el bypass de límites y el free OSS queda en la beta con allowlist.
- Depender de la gracia de Polar: descartado; la máquina de estados propia manda y configura Polar en 7 días solo como espejo.
- Pack automático de créditos en V1: descartado porque el PRD no fija precio y agrega alcance; queda el crédito manual de soporte.
- Automatizar Fundadores: descartado; cupón manual para los primeros 10 clientes pagos.

## Consequences

La expiración del trial deja la cuenta en solo lectura hasta contratar; se puede reanudar al suscribirse. Los cambios de cantidad de devs/repos se liquidan en el ciclo siguiente en mensuales y con upgrade prorrateado en anuales. Los casos de borde de Indie se detectan desde instalación/webhooks y se muestran en el dashboard. Los impagos tienen una ventana determinista de 7 días de servicio y reactivación automática si Polar cobra antes del día 21. Los créditos manuales y Fundadores requieren intervención de soporte en Polar.
