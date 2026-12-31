# 8–12 Minute Walkthrough Outline

Use this as a speaking guide and put the API key in Postman’s local variable only. Do not show the Render environment value in the recording. Speak naturally in your own words and capture your actual live requests.

## 0:00–1:00 — Introduction

- State the goal: a small order-management REST API for Code To Couture.
- Show the public GitHub repository and deployed base URL.
- Mention the free Render instance can sleep while idle and uses ephemeral storage.

## 1:00–2:30 — Project structure and local setup

- Show `src/app.js`, `src/store.js`, and `src/validation.js` and describe each responsibility.
- Show the README setup commands and the `API_KEY` configuration.
- Explain that the implementation uses Node built-ins and does not need runtime packages.

## 2:30–4:30 — API behavior in Postman

- Show the health check and list requests against the deployed base URL.
- Run create, read, update to `paid`, and cancel in order.
- Point out the collection variable that stores the created order ID.
- Show a validation error and an unauthenticated write returning an error.

## 4:30–6:00 — Implementation choices

- Explain the order state rules and the validation boundary.
- Show the write API-key check and the constant-time comparison.
- Explain idempotency behavior and why a repeated checkout key returns the first order.
- Describe the process-local rate limiter and its limit across multiple instances.

## 6:00–7:30 — Tests

- Run `npm test` in the terminal.
- Briefly explain coverage for the lifecycle, authentication, validation, idempotency, conflicts, missing orders, and rate limiting.
- Show `scripts/rate-limit-check.mjs` and run it against the live service after setting `BASE_URL` and `API_KEY` in the terminal environment without echoing the secret.

## 7:30–9:30 — Webhook reliability design

- Show `docs/system-design.md` and the embedded `docs/webhook-architecture.svg`.
- Walk through signature verification, durable receipt, fast acknowledgement, queue processing, deduplication, retries, and dead-letter handling.
- Call out monitoring and replay as operational needs.

## 9:30–10:30 — API documentation and close

- Show `openapi.yaml` and the Postman collection.
- Mention the main trade-offs: single-process JSON storage, ephemeral hosted data, process-local rate limiting, and the production upgrade path to a database and shared rate-limit store.
- End with the GitHub repository and deployed API links.

## Before recording

1. Set Postman `apiKey` from Render’s environment page without recording that page.
2. Run the live collection and confirm create/read/update/cancel responses.
3. In PowerShell, set `BASE_URL` and `API_KEY` as session environment variables, then run `node scripts/rate-limit-check.mjs`. Do not print the key. Save the terminal output for submission.
4. Record between 8 and 12 minutes, upload it to the requested share service, and confirm the reviewer can open it.
5. Email the GitHub link, deployed URL, and recording link using the assignment’s recipient and subject `BE-CTC-2026`.
