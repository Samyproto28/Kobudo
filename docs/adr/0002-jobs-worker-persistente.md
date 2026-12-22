# Jobs en Postgres con worker persistente

Los webhooks de GitHub deben responder rápido y el análisis con LLM o la generación y verificación de un Fix PR pueden exceder el request web. En V1 no se usa una cola gestionada ni ejecución síncrona.

## Decisión

- Tabla de jobs en Postgres como cola durable. Un worker persistente en Railway, servicio separado del web en el mismo repo, hace polling cada pocos segundos; opcionalmente puede haber un kickoff inmediato.
- La UI hace polling del estado del job.
- Cada job ejecuta un paso acotado; si hace falta más trabajo, encadena otro job.
- Lease con vencimiento, reintentos con backoff e idempotencia por repo, PR, head SHA y finding para no duplicar comentarios, hallazgos ni Fix PRs.
- El webhook valida la firma y encola; nunca procesa en el request. La generación del parche y la verificación estática corren en el worker, nunca en el request web.

## Considered Options

- Vercel Cron y `maxDuration`: descartados al migrar el hosting a Railway.
- Cola gestionada (Inngest, Trigger.dev, QStash) o ejecución síncrona: descartadas en V1 por operación extra y timeouts.

## Consequences

El worker se despliega como proceso persistente y requiere leases, backoff, limpieza de jobs vencidos y recuperación al reiniciar. La UI muestra estados reales mediante polling. El processing de un Fix PR puede sobrevivir a un reinicio sin duplicar escrituras.
