<div align="center">

# hono-webhook-verify

**Webhook signature verification for [Hono](https://hono.dev).**<br>
One middleware checks Stripe, GitHub, Slack and five more providers, so forged requests never reach your handler.

[![npm](https://img.shields.io/npm/v/hono-webhook-verify)](https://www.npmjs.com/package/hono-webhook-verify)
[![npm downloads](https://img.shields.io/npm/dw/hono-webhook-verify)](https://www.npmjs.com/package/hono-webhook-verify)
[![CI](https://github.com/paveg/hono-webhook-verify/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/hono-webhook-verify/actions/workflows/ci.yml)
[![bundle size](https://img.shields.io/bundlephobia/minzip/hono-webhook-verify)](https://bundlephobia.com/package/hono-webhook-verify)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Install](#install) · [Quick start](#quick-start) · [Providers](#providers) ·
[Retries](#deduplicating-retries) · [Errors](#errors) · [Guide](docs/guide.md)

</div>

## Why hono-webhook-verify

Every provider signs webhooks differently: different headers, encodings, timestamp rules and
algorithms. Getting one detail wrong either rejects real deliveries or, worse, accepts forged ones.

|  |  |
| --- | --- |
| 🔌 **Eight providers built in** | Stripe, GitHub, Slack, Shopify, Twilio, LINE, Discord and Standard Webhooks (svix). |
| 🛡️ **Careful crypto** | Constant-time comparison on decoded bytes, timestamp windows against replay, Ed25519 for Discord. |
| 🧾 **Verified data on the context** | The raw body, the parsed payload, the provider name and the sender's delivery ID. |
| 🔁 **Retry-safe** | `webhookId` pairs with [hono-idempotency](https://github.com/paveg/hono-idempotency) to run the handler once per delivery. |
| 🧩 **Any other sender** | `defineProvider()` and the exported crypto helpers cover custom webhooks. |
| 🪶 **Runs anywhere** | Web Crypto only, no runtime dependencies. Cloudflare Workers, Deno, Bun and Node.js. |

## Install

```sh
npm install hono-webhook-verify   # or: pnpm add / bun add / deno add npm:hono-webhook-verify
```

| Requirement | Version |
| --- | --- |
| Hono | `>=4.13.7` (Hono 4 and Hono 5 are tested in CI) |
| Node.js | `>=22` (CI runs 22, 24 and 26) |
| TypeScript | 5.0 or later. The published types are checked against 5.0 through 7.0 in CI. |

## Quick start

```ts
import { Hono } from "hono";
import { webhookVerify, type WebhookVerifyVariables } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post(
	"/webhooks/stripe",
	webhookVerify({ provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET }) }),
	(c) => {
		const event = c.get("webhookPayload") as { type: string };
		console.log(`Stripe sent ${event.type}`);
		return c.json({ received: true });
	},
);

export default app;
```

A request with a missing or wrong signature never reaches the handler. It gets a `401` in
[RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) format:

```http
HTTP/1.1 401 Unauthorized
Content-Type: application/problem+json; charset=utf-8

{
  "type": "https://hono-webhook-verify.dev/errors/invalid-signature",
  "title": "Webhook signature verification failed",
  "status": 401,
  "detail": "Signature verification failed"
}
```

The middleware reads the body itself. Don't read it in an earlier middleware, or the signature
check sees a different body.

## Providers

| Provider | Import from `hono-webhook-verify/providers/…` | Options | Signature |
| --- | --- | --- | --- |
| Stripe | `stripe` | `secret`, `tolerance?` | `Stripe-Signature`, HMAC-SHA256 with timestamp |
| GitHub | `github` | `secret` | `X-Hub-Signature-256`, HMAC-SHA256 |
| Slack | `slack` | `signingSecret`, `tolerance?` | `X-Slack-Signature`, HMAC-SHA256 with timestamp |
| Shopify | `shopify` | `secret` | `X-Shopify-Hmac-Sha256`, HMAC-SHA256 (base64) |
| Twilio | `twilio` | `authToken` | `X-Twilio-Signature`, HMAC-SHA1 over URL and params |
| LINE | `line` | `channelSecret` | `X-Line-Signature`, HMAC-SHA256 (base64) |
| Discord | `discord` | `publicKey` (hex) | `X-Signature-Ed25519`, Ed25519 |
| Standard Webhooks | `standard-webhooks` → `standardWebhooks` | `secret` or `secrets`, `tolerance?` | `webhook-signature`, HMAC-SHA256 (svix-compatible) |

`tolerance` is the allowed clock difference in seconds (default 300); a value that is not a
non-negative number throws. Every factory checks its
secret when it is created and throws on an empty one, so a missing environment variable fails at
startup instead of on the first delivery.

```ts
import { github } from "hono-webhook-verify/providers/github";
import { slack } from "hono-webhook-verify/providers/slack";

github({ secret: process.env.GITHUB_WEBHOOK_SECRET });
slack({ signingSecret: process.env.SLACK_SIGNING_SECRET, tolerance: 600 });
```

Need another sender? Write a provider with [`defineProvider()`](docs/guide.md#custom-providers).
Sending your own Standard Webhooks? [`signStandardWebhook()`](docs/guide.md#signing-standard-webhooks)
produces the headers.

## What the handler gets

| Variable | Type | Value |
| --- | --- | --- |
| `webhookRawBody` | `string` | The raw request body, exactly as signed |
| `webhookPayload` | `unknown` | The body parsed as JSON, or `null` when it is not JSON |
| `webhookProvider` | `string` | The provider name, such as `"stripe"` |
| `webhookId` | `string \| undefined` | The sender's delivery ID, when the provider has one |

Add `WebhookVerifyVariables` to your app's `Variables`, as in the quick start, to type them.

## Deduplicating retries

Senders retry, so one event can arrive more than once. `webhookId` holds the sender's delivery
ID: the event `id` for Stripe, `X-GitHub-Delivery` for GitHub, `event_id` for Slack's Events API,
`X-Shopify-Webhook-Id` for Shopify and `webhook-id` for Standard Webhooks. Twilio, LINE and Discord
have none.

Use it as the key for [hono-idempotency](https://github.com/paveg/hono-idempotency) (v0.10.0 or
later) and the handler runs once per delivery:

```ts
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { idempotency } from "hono-idempotency";
import { d1Store } from "hono-idempotency/stores/cloudflare-d1";
import { webhookVerify, type WebhookVerifyVariables } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post(
	"/webhooks/stripe",
	webhookVerify({ provider: stripe({ secret: env.STRIPE_WEBHOOK_SECRET }) }),
	idempotency({
		// Stripe retries for up to 3 days; records last 24 hours by default.
		store: d1Store({ database: env.IDEMPOTENCY_DB, ttl: 3 * 24 * 60 * 60 }),
		cacheKeyPrefix: "stripe",
		key: (c) => c.get("webhookId"),
	}),
	(c) => c.json({ received: true }),
);
```

Requests without a `webhookId` pass through without deduplication. GitHub and Shopify do not sign
the delivery ID header, which matters if a signed request leaks; the
[guide](docs/guide.md#webhookid-and-replay) explains the risk and what to do about it.

## Errors

| Problem `type` ends in | Status | When |
| --- | --- | --- |
| `missing-signature` | 401 | The signature header is missing |
| `invalid-signature` | 401 | The signature does not match |
| `timestamp-expired` | 401 | The signed timestamp is outside `tolerance` |
| `body-read-failed` | 400 | The request body could not be read |
| `payload-too-large` | 413 | The request body is over `maxRequestBodySize` |

Pass `onError` to log failures or send your own response:

```ts
import { webhookVerify } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

webhookVerify({
	provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET }),
	onError: (error, c) => {
		console.warn("Webhook rejected:", error.title, error.detail);
		return c.json({ error: "Invalid webhook" }, 401);
	},
});
```

When [hono-problem-details](https://github.com/paveg/hono-problem-details) is installed, it builds
the default responses. Nothing to configure.

## Body size limit

The middleware reads the whole request body before it checks the signature, so it caps how large
that body may be. The default is 4 MiB, which is well above any real webhook. A request over the
limit is rejected with `413` before the body is fully buffered: a declared `Content-Length` over
the limit is refused up front, and a chunked body with no `Content-Length` is metered as it
streams in and cut off once it passes the limit. Set your own limit with `maxRequestBodySize`
(bytes), or pass `Infinity` to turn the check off.

```ts
import { webhookVerify } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

webhookVerify({
	provider: stripe({ secret: process.env.STRIPE_WEBHOOK_SECRET }),
	maxRequestBodySize: 1024 * 1024, // 1 MiB
});
```

## Running on Workers, Deno and Bun

On Cloudflare Workers, read secrets from the importable `env`:

```ts
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { webhookVerify } from "hono-webhook-verify";
import { github } from "hono-webhook-verify/providers/github";

const app = new Hono();

app.post(
	"/webhooks/github",
	webhookVerify({ provider: github({ secret: env.GITHUB_WEBHOOK_SECRET }) }),
	(c) => c.json({ received: true }),
);

export default app;
```

On Deno, use `Deno.env.get(…)` and `Deno.serve(app.fetch)`; on Bun, `Bun.env` and
`export default app`. The [guide](docs/guide.md#runtimes) has complete examples, one endpoint for
several providers, and a troubleshooting checklist.

## The Hono family

| Package | What it does |
| --- | --- |
| [hono-problem-details](https://github.com/paveg/hono-problem-details) | RFC 9457 error responses |
| [hono-idempotency](https://github.com/paveg/hono-idempotency) | Stripe-style `Idempotency-Key` handling with pluggable stores |
| **hono-webhook-verify** | Webhook signature checks (this package) |
| [hono-cf-access](https://github.com/paveg/hono-cf-access) | Country and ASN blocking and maintenance mode on Cloudflare Workers |

## Documentation

- [Guide](docs/guide.md): custom providers, signing, multi-provider endpoints, runtimes, troubleshooting, security notes
- [llms.txt](llms.txt): a short reference for AI coding assistants
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md)

## License

[MIT](LICENSE)
