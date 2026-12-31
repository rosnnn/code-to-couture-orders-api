# Shopify webhook reliability design

![Shopify webhook processing architecture](webhook-architecture.svg)

## Flow and reliability

1. Shopify sends the raw request body and delivery identifiers over HTTPS. The ingress endpoint verifies the HMAC against the raw bytes, validates the topic and shop, and rejects malformed or unauthenticated requests.
2. In one durable transaction, ingress inserts the event into an inbox table with a unique `(shop_id, event_id)` constraint and an outbox row. It returns `200` only after commit. A repeated delivery finds the existing event and receives `200` without creating new work. If durable storage is unavailable, return a retryable 5xx so Shopify can redeliver.
3. An outbox publisher moves committed work to a durable queue. The outbox closes the gap where the database commit succeeds but queue publication fails. Queue messages carry the internal event ID, shop, topic, payload reference, and attempt count.
4. Workers claim a message with a visibility timeout. Before applying side effects, a worker atomically claims `(shop_id, event_id)` in the idempotency ledger. It runs the downstream operation using that same key where supported, then records completion and acknowledges the queue message. A crash before acknowledgement causes redelivery; the ledger and downstream idempotency key make the repeat safe.
5. Transient errors retry with exponential backoff and jitter, for example 1, 2, 4, 8, then 16 minutes, capped at a configured maximum. Permanent validation errors are marked failed without retry. After a bounded number of attempts, move the message to a dead-letter queue, preserve the error and payload reference, and alert an operator. Replay is an audited action and retains the original idempotency key.

## Monitoring and operations

Track webhook request rate, HMAC failures, acknowledgment latency, inbox/outbox age, queue depth and oldest-message age, worker throughput, retry counts, downstream latency/error rate, duplicate deliveries, and dead-letter count. Alert on sustained queue age, growing backlog, elevated 5xx, no worker heartbeat, or any DLQ growth. Attach shop, topic, event ID, and correlation ID to structured logs while redacting secrets and personal data. Retain event payloads only for the documented business and privacy retention period.

## Trade-offs

The API acknowledges after durable persistence rather than waiting for downstream work, keeping Shopify deliveries short and isolating downstream outages. Delivery is at least once, so idempotency is mandatory. A relational inbox/outbox plus managed queue is straightforward to audit and replay. At larger volume, partition queues by shop or event type and scale workers independently. The diagram shows logical components; a production deployment can map them to PostgreSQL, SQS, and container workers.
