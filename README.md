# Code To Couture - Order Management API

A small dependency-free Node.js REST API for order creation, reads, updates, and cancellation. It includes API-key protection for writes, input validation, idempotency keys, and a configurable in-memory write rate limiter.

## Requirements

- Node.js 20 or newer
- npm (included with Node.js)

## Run locally

```sh
npm test
npm start
```

The server listens on `http://localhost:3000`. It stores orders in `data/orders.json` by default. Set `DATA_DIR` to change the storage directory. Configure the API key before starting the server; the development fallback is intentionally not suitable for deployment.

PowerShell example:

```powershell
$env:API_KEY = 'use-a-long-random-secret-here'
$env:PORT = '3000'
npm start
```

## API

All successful order responses use `{ "data": ... }`; collection responses also contain `count`. Errors use `{ "error": { "code", "message", "details?" } }`. Prices are numeric unit amounts in the store's currency; currency conversion and tax calculation are outside this assignment's scope.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | No | Liveness check |
| GET | `/api/v1/orders?status=pending` | No | List all orders, optionally filtered by status |
| POST | `/api/v1/orders` | API key | Create an order; optional `Idempotency-Key` header |
| GET | `/api/v1/orders/{orderId}` | No | Read one order |
| PATCH | `/api/v1/orders/{orderId}` | API key | Update customer, items, and/or status |
| DELETE | `/api/v1/orders/{orderId}` | API key | Cancel an order (idempotent) |

Example:

```sh
curl -i http://localhost:3000/api/v1/orders \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: use-a-long-random-secret-here' \
  -H 'Idempotency-Key: checkout-2026-0001' \
  -d '{"customer":"Asha Rao","items":[{"product":"Silk scarf","quantity":2,"price":49.5}]}'
```

New orders default to `pending`. Accepted statuses are `pending`, `paid`, `shipped`, and `cancelled`. Shipped orders cannot be edited or cancelled; cancelled orders cannot be edited; paid orders cannot transition back to pending. Write requests have a 1 MB JSON limit. The default rate limit is 30 authenticated writes per client address per 60 seconds; configure `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_MS`.

## Tests and API exploration

`npm test` runs the Node built-in test runner against temporary isolated storage. The suite covers health/list, the full order lifecycle, authentication, validation, idempotency, state conflicts, not-found handling, and rate limiting.

- OpenAPI contract and response examples: [`openapi.yaml`](openapi.yaml)
- Importable Postman collection: [`postman/Code-To-Couture-Orders.postman_collection.json`](postman/Code-To-Couture-Orders.postman_collection.json)
- Set the collection's `baseUrl` to the deployed origin and `apiKey` to the deployment secret. Run Health, Create, Read, Update, then Cancel. Create saves the order ID to a collection variable.
- After deployment, set `BASE_URL` and `API_KEY`, then run `node scripts/rate-limit-check.mjs` to capture rate-limit evidence from the live API. Save the terminal output for the submission; the script expects at least one `429` after the configured write limit.

## Design choices and trade-offs

- The service uses only Node built-ins to keep local setup small and avoid supply-chain dependencies.
- `OrderStore` serializes mutations within one process and writes a temporary file before atomic rename. This is adequate for a single instance and a take-home exercise. It is not a multi-instance database: horizontal scaling requires PostgreSQL or another transactional database with unique constraints.
- API keys are compared with a constant-time comparison and are supplied in `X-API-Key`. Use a secret manager and rotate the deployment key. The example fallback exists only to make local exploration convenient.
- Idempotency keys map to the first created order and are persisted alongside orders. Reusing a key returns the original order. A production implementation should scope keys by account/shop, store a request hash, expire old records, and reject reuse with a different payload.
- Rate limits are process-local and reset on restart. Production multi-instance deployments should use a shared store such as Redis. Requests are rate limited after successful authentication.
- The API exposes cancellation as `DELETE`, but retains the order and changes its status to `cancelled` so the action is auditable.

## Deployment

`render.yaml` describes a Render web service and persistent data disk. The service needs persistent storage because the JSON repository is intentionally durable. If the host requires a paid plan for a persistent disk, select one before provisioning; do not deploy this file-backed implementation on ephemeral storage for a submission demo.

1. Push this repository to GitHub and create a Render service from the repository using the blueprint. Review the plan and disk cost in Render before creating it.
2. Set `API_KEY` to a long random secret in the service environment. Set `DATA_DIR=/var/data` (the blueprint already does this).
3. Deploy and verify `https://<service>.onrender.com/health` returns `200`.
4. Replace the placeholder server URL in `openapi.yaml` and `baseUrl` in the Postman collection with the actual service origin. Configure the Postman `apiKey` variable locally; do not commit the secret.
5. Run the Postman collection against that live origin and save representative responses for your submission.

The deployment URL cannot be filled in until the repository is pushed and a hosting service is created. Hosting and a persistent volume require access to the user's external account and may incur a charge; no account or budget was provided in this workspace.

## System design write-up

See [`docs/system-design.md`](docs/system-design.md). It includes the required embedded architecture diagram at [`docs/webhook-architecture.svg`](docs/webhook-architecture.svg), and covers durable receipt, retries, deduplication, monitoring, operational handling, and design trade-offs.

## Submission checklist

- [x] REST API source and unit tests
- [x] README with setup, choices, and trade-offs
- [x] System design write-up with embedded diagram image
- [x] OpenAPI document and Postman collection examples
- [x] Render deployment blueprint
- [ ] Publicly deployed base URL and live requests (requires hosting account, persistent disk, and deployment)
- [ ] 8-12 minute screen recording with the live API and walkthrough (requires recording and share link)
- [ ] GitHub repository link and submission email with subject code `BE-CTC-2026`

Do not include the API key in screenshots, recordings, source control, or email. The walkthrough should show the live requests, explain the main API code and tests, then walk through the architecture diagram in your own words.
