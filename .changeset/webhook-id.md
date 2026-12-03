---
"hono-webhook-verify": minor
---

No breaking changes. Add a `webhookId` context variable with the sender's ID for the delivery, so handlers can deduplicate retries: Stripe's event `id`, GitHub's `X-GitHub-Delivery`, Slack's `event_id`, Shopify's `X-Shopify-Webhook-Id`, and the Standard Webhooks `webhook-id` header. Twilio, LINE and Discord leave it `undefined`. Providers gain an optional `getId` method (also accepted by `defineProvider`), and the `WebhookIdContext` type is exported.
