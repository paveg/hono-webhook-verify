# hono-webhook-verify

[![npm version](https://img.shields.io/npm/v/hono-webhook-verify)](https://www.npmjs.com/package/hono-webhook-verify)
[![CI](https://github.com/paveg/hono-webhook-verify/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/hono-webhook-verify/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![CodeRabbit Pull Request Reviews](https://img.shields.io/coderabbit/prs/github/paveg/hono-webhook-verify?utm_source=oss&utm_medium=github&utm_campaign=paveg%2Fhono-webhook-verify&labelColor=171717&color=FF570A&link=https%3A%2F%2Fcoderabbit.ai&label=CodeRabbit+Reviews)](https://coderabbit.ai)
[![Devin Wiki](https://img.shields.io/badge/Devin-Wiki-blue)](https://app.devin.ai/org/ryota-ikezawa/wiki/paveg/hono-webhook-verify)

Webhook signature verification middleware for [Hono](https://hono.dev). Verify webhooks from any provider with one line.

Works on Cloudflare Workers, Deno, Bun, Node.js, and any platform that supports the Web Crypto API.

## Supported Providers

| Provider | Signature Header | Algorithm |
|----------|-----------------|-----------|
| **Stripe** | `Stripe-Signature` | HMAC-SHA256 + timestamp |
| **GitHub** | `X-Hub-Signature-256` | HMAC-SHA256 |
| **Slack** | `X-Slack-Signature` | HMAC-SHA256 + timestamp |
| **Shopify** | `X-Shopify-Hmac-Sha256` | HMAC-SHA256 (base64) |
| **Twilio** | `X-Twilio-Signature` | HMAC-SHA1 + URL + params |
| **LINE** | `X-Line-Signature` | HMAC-SHA256 (base64) |
| **Discord** | `X-Signature-Ed25519` | Ed25519 |
| **Standard Webhooks** | `webhook-signature` | HMAC-SHA256 (svix-compatible) |
| **Custom** | Any | `defineProvider()` |

## Requirements

- **Node.js**: `>= 22` (Node 20 reached EOL on 2026-04-30). Also runs on Cloudflare Workers, Deno, and Bun.
- **TypeScript**: `>= 5.0` — verified in CI against TS 5.0 / 5.4 / 5.7 / 5.9 to guard the published `.d.ts` against silent breakage.
- **Hono**: `>= 4.0`

## Installation

```bash
npm install hono-webhook-verify
# or
pnpm add hono-webhook-verify
# or
bun add hono-webhook-verify
```

## Quick Start

```ts
import { Hono } from "hono";
import { webhookVerify } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

import type { WebhookVerifyVariables } from "hono-webhook-verify";

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post(
  "/webhooks/stripe",
  webhookVerify({
    provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET! }),
  }),
  (c) => {
    const payload = c.get("webhookPayload");
    const rawBody = c.get("webhookRawBody");
    const provider = c.get("webhookProvider"); // "stripe"
    return c.json({ received: true });
  },
);

export default app;
```

## Providers

### Stripe

```ts
import { stripe } from "hono-webhook-verify/providers/stripe";

webhookVerify({
  provider: stripe({
    secret: "whsec_...",
    tolerance: 300, // optional: timestamp tolerance in seconds (default: 300)
  }),
});
```

### GitHub

```ts
import { github } from "hono-webhook-verify/providers/github";

webhookVerify({
  provider: github({ secret: "your-webhook-secret" }),
});
```

### Slack

```ts
import { slack } from "hono-webhook-verify/providers/slack";

webhookVerify({
  provider: slack({
    signingSecret: "your-signing-secret",
    tolerance: 300, // optional: timestamp tolerance in seconds (default: 300)
  }),
});
```

### Shopify

```ts
import { shopify } from "hono-webhook-verify/providers/shopify";

webhookVerify({
  provider: shopify({ secret: "your-webhook-secret" }),
});
```

### Twilio

```ts
import { twilio } from "hono-webhook-verify/providers/twilio";

webhookVerify({
  provider: twilio({ authToken: "your-auth-token" }),
});
```

### LINE

```ts
import { line } from "hono-webhook-verify/providers/line";

webhookVerify({
  provider: line({ channelSecret: "your-channel-secret" }),
});
```

### Discord

```ts
import { discord } from "hono-webhook-verify/providers/discord";

webhookVerify({
  provider: discord({ publicKey: "your-ed25519-public-key-hex" }),
});
```

### Standard Webhooks (svix-compatible)

```ts
import { standardWebhooks } from "hono-webhook-verify/providers/standard-webhooks";

webhookVerify({
  provider: standardWebhooks({
    secret: "whsec_...", // base64-encoded secret with optional whsec_ prefix
    tolerance: 300, // optional: timestamp tolerance in seconds (default: 300)
  }),
});
```

To send your own Standard Webhooks-formatted webhooks, `signStandardWebhook()` mirrors
the provider's verification logic and produces the headers a receiver expects:

```ts
import { signStandardWebhook } from "hono-webhook-verify/providers/standard-webhooks";

const headers = await signStandardWebhook({
  secret: "whsec_...", // same handling as standardWebhooks(): optional whsec_ prefix
  id: "msg_01j...",
  timestamp: 1755300000, // optional, seconds; defaults to Math.floor(Date.now() / 1000)
  body: rawBodyString,
});
// => { "webhook-id": "msg_01j...", "webhook-timestamp": "1755300000", "webhook-signature": "v1,..." }

await fetch(destinationUrl, { method: "POST", headers, body: rawBodyString });
```

Pass `secrets: string[]` instead of `secret` to sign with multiple secrets for key
rotation — one `v1,` signature is emitted per secret, space-separated, matching the
format `standardWebhooks()` already accepts on the receiving end. At most 10 secrets
are accepted, since the verifier only inspects the first 10 signatures.

`signStandardWebhook()` throws on an empty or non-base64 secret, on more than 10
secrets, on a non-positive or non-integer timestamp, and on an `id` that is empty,
contains whitespace or non-ASCII characters, or contains `.` (the Standard Webhooks
spec forbids `.` in ids because the signed content is `id.timestamp.body`).

### Custom Provider

Use `defineProvider()` with the built-in crypto utilities to create a provider for any webhook source:

```ts
import {
  defineProvider,
  webhookVerify,
  hmac,
  fromHex,
  timingSafeEqual,
} from "hono-webhook-verify";

const myProvider = defineProvider<{ secret: string }>((options) => ({
  name: "my-service",
  async verify({ rawBody, headers }) {
    const signature = headers.get("X-My-Signature");
    if (!signature) {
      return { valid: false, reason: "missing-signature" };
    }
    const expected = await hmac("SHA-256", options.secret, rawBody);
    const received = fromHex(signature);
    if (!received || !timingSafeEqual(expected, received)) {
      return { valid: false, reason: "invalid-signature" };
    }
    return { valid: true };
  },
}));

app.post(
  "/webhooks/my-service",
  webhookVerify({ provider: myProvider({ secret: "..." }) }),
  (c) => c.json({ ok: true }),
);
```

Available crypto utilities: `hmac`, `toHex`, `fromHex`, `toBase64`, `fromBase64`, `timingSafeEqual`.

## Context Variables

After successful verification, the middleware sets these variables on the Hono context:

| Variable | Type | Description |
|----------|------|-------------|
| `webhookRawBody` | `string` | The raw request body |
| `webhookPayload` | `unknown` | Parsed JSON payload (or `null` if not JSON) |
| `webhookProvider` | `string` | Provider name (e.g., `"stripe"`, `"github"`) |
| `webhookId` | `string \| undefined` (optional) | The sender's ID for this delivery, for deduplicating retries (see below) |

### Deduplicating retries with `webhookId`

Senders retry deliveries, so the same event can reach your handler more than once. `webhookId` gives you the sender's ID for the delivery, read from where each provider puts it:

| Provider | Source |
|----------|--------|
| Stripe | `id` in the body (the event ID, e.g. `evt_...`) |
| GitHub | `X-GitHub-Delivery` header |
| Slack | `event_id` in the body (Events API only; slash commands and interactions have none) |
| Shopify | `X-Shopify-Webhook-Id` header |
| Standard Webhooks | `webhook-id` header |
| Twilio, LINE, Discord | not set (`undefined`) |

`webhookId` is set only when the provider finds an ID; otherwise the variable is left as it was.

> **Note:** GitHub's and Shopify's signatures cover only the body, not the `X-GitHub-Delivery` / `X-Shopify-Webhook-Id` header. The sender's own retries keep the same ID, so they are deduplicated. But anyone holding a copy of a signed request can resend it with a different ID and it passes verification and runs the handler again, and a signed request sent first under a known ID makes the real delivery with that ID fail the fingerprint check. Neither provider signs a timestamp, so this replay risk exists without `webhookId` too. If it matters, also deduplicate on an ID inside the signed body (for example the resource's own ID), keep the secret private, and rotate it if a signed request leaks.

Keep idempotency records at least as long as the sender retries. hono-idempotency stores records for 24 hours by default, while Stripe retries for up to 3 days, so set the store's `ttl` to cover that.

Pair it with [hono-idempotency](https://github.com/paveg/hono-idempotency) to run the handler once per delivery. This needs hono-idempotency v0.10.0 or later, which added the `key` option. Requests without a `webhookId` (Twilio, LINE, Discord, and Slack requests without an `event_id`) pass through without deduplication, so their retries can run the handler again.

```ts
import { idempotency } from "hono-idempotency";
import { d1Store } from "hono-idempotency/stores/cloudflare-d1";

app.post(
  "/webhooks/stripe",
  webhookVerify({ provider: stripe({ secret: env.STRIPE_WEBHOOK_SECRET }) }),
  idempotency({
    store: d1Store({ database: env.IDEMPOTENCY_DB, ttl: 3 * 24 * 60 * 60 }), // 3 days
    cacheKeyPrefix: "stripe",
    key: (c) => c.get("webhookId"),
  }),
  (c) => c.json({ received: true }),
);
```

A custom provider can supply its own ID with `getId`:

```ts
const custom = defineProvider<{ secret: string }>((options) => ({
  name: "custom",
  async verify({ rawBody, headers }) { /* ... */ },
  getId: ({ headers, payload }) => headers.get("X-Delivery-Id") ?? undefined,
}));
```

For TypeScript, use the `WebhookVerifyVariables` type:

```ts
import type { WebhookVerifyVariables } from "hono-webhook-verify";

const app = new Hono<{ Variables: WebhookVerifyVariables }>();
```

## Error Handling

By default, verification failures return a `401` response in [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457) format:

```json
{
  "type": "https://hono-webhook-verify.dev/errors/missing-signature",
  "title": "Missing webhook signature",
  "status": 401,
  "detail": "Required webhook signature header is missing"
}
```

When [hono-problem-details](https://github.com/paveg/hono-problem-details) is installed, error responses are generated using its `problemDetails().getResponse()`. Otherwise, a built-in fallback is used. No configuration needed — detection is automatic.

Use the `onError` callback for custom error responses:

```ts
// Logging
webhookVerify({
  provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET! }),
  onError: (error, c) => {
    console.error("Webhook verification failed:", error.title, error.detail);
    return c.json({ error: "Invalid webhook" }, 401);
  },
});
```

```ts
// Custom error response with logging
webhookVerify({
  provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET! }),
  onError: (error, c) => {
    console.error("Webhook verification failed:", error.detail);
    return c.json({ error: error.title }, error.status as 400 | 401);
  },
});
```

### Error Helpers

When wrapping the middleware or building a higher-level handler, use these helpers to construct `WebhookVerifyError` objects matching the same Problem Details format:

```ts
import { invalidSignature } from "hono-webhook-verify";

const error = invalidSignature("HMAC mismatch");
// => {
//   type: "https://hono-webhook-verify.dev/errors/invalid-signature",
//   title: "Webhook signature verification failed",
//   status: 401,
//   detail: "HMAC mismatch",
// }
```

| Helper | Status | Use when |
|--------|--------|----------|
| `missingSignature(detail)` | 401 | Required signature header is absent |
| `invalidSignature(detail)` | 401 | HMAC / Ed25519 verification fails |
| `timestampExpired(detail)` | 401 | Replay window exceeded |
| `bodyReadFailed(detail)` | 400 | Request body could not be read |

## Provider Auto-Detection

Use `detectProvider()` to identify the webhook source from request headers:

```ts
import { detectProvider } from "hono-webhook-verify";

const provider = detectProvider(request.headers);
// => "stripe" | "github" | "slack" | "shopify" | "twilio" | "line" | "discord" | "standard-webhooks" | null
```

### Multi-Provider Endpoint

Handle multiple webhook providers on a single endpoint:

```ts
import { Hono } from "hono";
import { detectProvider, webhookVerify } from "hono-webhook-verify";
import type { WebhookVerifyVariables } from "hono-webhook-verify";
import { github } from "hono-webhook-verify/providers/github";
import { stripe } from "hono-webhook-verify/providers/stripe";

const providers = {
  stripe: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET! }),
  github: github({ secret: process.env.GITHUB_WEBHOOK_SECRET! }),
};

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post("/webhooks", async (c, next) => {
  const name = detectProvider(c.req.raw.headers);
  const provider = name ? providers[name as keyof typeof providers] : undefined;
  if (!provider) {
    return c.json({ error: "Unknown webhook provider" }, 400);
  }
  return webhookVerify({ provider })(c, next);
}, (c) => {
  const provider = c.get("webhookProvider");
  const payload = c.get("webhookPayload");
  console.log(`Received ${provider} webhook`);
  return c.json({ received: true });
});
```

## Runtime Examples

### Cloudflare Workers

```ts
import { Hono } from "hono";
import { webhookVerify } from "hono-webhook-verify";
import type { WebhookVerifyVariables } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

type Bindings = { STRIPE_WEBHOOK_SECRET: string };

const app = new Hono<{ Bindings: Bindings; Variables: WebhookVerifyVariables }>();

app.post("/webhooks/stripe", (c, next) => {
  const middleware = webhookVerify({
    provider: stripe({ secret: c.env.STRIPE_WEBHOOK_SECRET }),
  });
  return middleware(c, next);
}, (c) => {
  return c.json({ received: true });
});

export default app;
```

### Deno

```ts
import { Hono } from "npm:hono";
import { webhookVerify } from "npm:hono-webhook-verify";
import { github } from "npm:hono-webhook-verify/providers/github";

const app = new Hono();

app.post("/webhooks/github",
  webhookVerify({
    provider: github({ secret: Deno.env.get("GITHUB_WEBHOOK_SECRET")! }),
  }),
  (c) => c.json({ received: true }),
);

Deno.serve(app.fetch);
```

### Bun

```ts
import { Hono } from "hono";
import { webhookVerify } from "hono-webhook-verify";
import { github } from "hono-webhook-verify/providers/github";

const app = new Hono();

app.post("/webhooks/github",
  webhookVerify({
    provider: github({ secret: Bun.env.GITHUB_WEBHOOK_SECRET! }),
  }),
  (c) => c.json({ received: true }),
);

export default app;
```

## Troubleshooting

### Signature verification fails

- **Check the secret format**: Stripe uses `whsec_...` prefix. Standard Webhooks secrets are base64-encoded (with optional `whsec_` prefix). Discord requires a hex-encoded Ed25519 public key.
- **Don't read the body before the middleware**: `webhookVerify` reads `c.req.text()` internally. If another middleware consumes the body first, verification will fail because the raw body won't match the signature.
- **Environment variables**: Ensure your secret is loaded correctly. An extra newline or whitespace in `.env` can cause mismatches.

### Timestamp expired

- **Clock skew**: Ensure your server's clock is synchronized (NTP). Providers like Stripe, Slack, and Standard Webhooks include timestamps and reject if the difference exceeds the tolerance (default: 300 seconds).
- **Increase tolerance**: If your processing pipeline has high latency, increase the `tolerance` option:
  ```ts
  stripe({ secret: "whsec_...", tolerance: 600 }) // 10 minutes
  ```

### Empty secret error

All providers validate that the secret is non-empty at construction time. If you see `"<provider>: secret must not be empty"`, check that your environment variable is set and not undefined.

### Twilio verification fails in production

Twilio signs the full request URL including the protocol and host. Behind a reverse proxy, `c.req.url` may report `http://` instead of `https://`. Ensure your proxy sets the correct `X-Forwarded-Proto` header and your app reconstructs the correct URL.

## Security

- All signature comparisons use constant-time comparison (`crypto.subtle.timingSafeEqual` when available, XOR fallback otherwise)
- Signatures are decoded to raw bytes before comparison to prevent timing leaks from string operations
- Timestamp-based providers (Stripe, Slack, Standard Webhooks) reject expired signatures to prevent replay attacks
- Discord uses Ed25519 asymmetric verification via `crypto.subtle.verify`

## License

[MIT](LICENSE)
