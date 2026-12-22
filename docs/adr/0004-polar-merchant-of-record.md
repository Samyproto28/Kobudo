# Polar como Merchant of Record

V1 necesita checkout, portal de cliente, suscripciones, trials e impuestos sin construir facturación propia. Se reemplaza el default de Stripe directo por Polar como Merchant of Record.

## Decisión

- Polar es el Merchant of Record: checkout, portal de cliente, suscripciones, trials, cobros e impuestos. La app integra solo contra Polar.
- Polar procesa los pagos con Stripe. Kobudo no integra Stripe directamente ni necesita API keys, productos o webhooks de Stripe; checkout, facturación y payouts se manejan desde Polar. En el onboarding de Polar pueden aparecer Stripe Connect Express o Stripe Identity para payout y verificación, y es normal.
- La app guarda IDs de Polar, estado de plan/suscripción y entitlements. Los webhooks de Polar son idempotentes por delivery/ID y nunca se confía en precios enviados por el cliente.
- `PRD-Kobudo-Security.md`, `WORKFLOW-KOBUDO-V1.md` y los prompts de la Slice 5b se mantienen con Polar. Staging usa Polar en modo test/sandbox; producción mantiene `billing` apagada hasta el gate.
- Los créditos adicionales y el descuento Fundadores se manejan manualmente en V1 según ADR-0010; no son productos automáticos de Polar.
- La documentación y el Trust Center aclaran que no hay integración directa con Stripe y que Polar procesa los pagos con Stripe. El Trust Center lista a Polar como Merchant of Record.

## Considered Options

- Stripe Checkout + Customer Portal directo: descartado por impuestos de Merchant of Record y operación extra. Polar usa Stripe por debajo para pagos y payouts, pero la app integra solo contra Polar.
- Facturación propia: descartada por alcance.

## Consequences

La app depende de Polar para checkout, portal, cobros e impuestos; no maneja datos de tarjeta ni credenciales de Stripe. El soporte maneja excepciones de créditos y Fundadores fuera del checkout automatizado. Los flujos de la Slice 5b y la verificación usan Polar test/sandbox en staging y nunca cobran en producción antes de su gate. Los reintentos de impago y la gracia propia de Kobudo se rigen por ADR-0010.
