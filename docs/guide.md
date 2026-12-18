# hono-webhook-verify guide

The [README](../README.md) covers setup and the everyday API. This guide covers the details. Every
TypeScript example here is type-checked in CI.

- [Provider options](#provider-options)
- [Custom providers](#custom-providers)
- [Signing Standard Webhooks](#signing-standard-webhooks)
- [`webhookId` and replay](#webhookid-and-replay)
- [Error helpers](#error-helpers)
- [One endpoint for several providers](#one-endpoint-for-several-providers)
- [Runtimes](#runtimes)
- [Troubleshooting](#troubleshooting)
- [Security notes](#security-notes)

## Provider options

```ts
import { discord } from "hono-webhook-verify/providers/discord";
import { github } from "hono-webhook-verify/providers/github";
import { line } from "hono-webhook-verify/providers/line";
import { shopify } from "hono-webhook-verify/providers/shopify";
import { slack } from "hono-webhook-verify/providers/slack";
import { standardWebhooks } from "hono-webhook-verify/providers/standard-webhooks";
import { stripe } from "hono-webhook-verify/providers/stripe";
import { twilio } from "hono-webhook-verify/providers/twilio";

stripe({ secret: "whsec_...", tolerance: 300 }); // tolerance in seconds, default 300
github({ secret: "your-webhook-secret" });
slack({ signingSecret: "your-signing-secret", tolerance: 300 });
shopify({ secret: "your-webhook-secret" });
twilio({ authToken: "your-auth-token" });
line({ channelSecret: "your-channel-secret" });
discord({ publicKey: "your-ed25519-public-key-hex" }); // 64 hex characters
standardWebhooks({ secret: "whsec_...", tolerance: 300 }); // base64, optional whsec_ prefix
```

`standardWebhooks()` also accepts `secrets: string[]` during key rotation.

## Custom providers

`defineProvider()` and the exported crypto helpers (`hmac`, `toHex`, `fromHex`, `toBase64`,
`fromBase64`, `timingSafeEqual`) cover any other sender:

```ts
import { Hono } from "hono";
import { defineProvider, fromHex, hmac, timingSafeEqual, webhookVerify } from "hono-webhook-verify";

const myService = defineProvider<{ secret: string }>((options) => ({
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
	// Optional: the sender's delivery ID, exposed as c.get("webhookId")
	getId: ({ headers }) => headers.get("X-Delivery-Id") ?? undefined,
}));

const app = new Hono();

app.post("/webhooks/my-service", webhookVerify({ provider: myService({ secret: "..." }) }), (c) =>
	c.json({ ok: true }),
);
```

Compare decoded bytes with `timingSafeEqual`, never strings with `===`. It throws on strings, so
pass the decoded `ArrayBuffer`, not the hex or base64 text.

## Signing Standard Webhooks

To send your own [Standard Webhooks](https://www.standardwebhooks.com/), `signStandardWebhook()`
mirrors the provider's verification and returns the headers a receiver expects:

```ts
import { signStandardWebhook } from "hono-webhook-verify/providers/standard-webhooks";

const body = JSON.stringify({ type: "invoice.paid" });

const headers = await signStandardWebhook({
	secret: "whsec_...", // optional whsec_ prefix, as in standardWebhooks()
	id: "msg_01j...",
	timestamp: 1755300000, // optional, seconds; defaults to now
	body,
});
// { "webhook-id": "msg_01j...", "webhook-timestamp": "1755300000", "webhook-signature": "v1,..." }

await fetch("https://example.com/webhooks", { method: "POST", headers, body });
```

Pass `secrets: string[]` instead of `secret` to sign with several secrets during key rotation. One
`v1,` signature is emitted per secret, space-separated, the format `standardWebhooks()` accepts. At
most 10 secrets are allowed, because the verifier reads only the first 10 signatures.

`signStandardWebhook()` throws on an empty or non-base64 secret, on more than 10 secrets, on a
timestamp that is not a positive integer, and on an `id` that is empty, contains whitespace or
non-ASCII characters, or contains `.` (the spec forbids `.` because the signed content is
`id.timestamp.body`).

## `webhookId` and replay

| Provider | `webhookId` comes from |
| --- | --- |
| Stripe | `id` in the body (the event ID, `evt_...`) |
| GitHub | `X-GitHub-Delivery` header |
| Slack | `event_id` in the body (Events API only; slash commands and interactions have none) |
| Shopify | `X-Shopify-Webhook-Id` header |
| Standard Webhooks | `webhook-id` header |
| Twilio, LINE, Discord | not set |

`webhookId` is set only when the provider finds an ID.

GitHub's and Shopify's signatures cover the body, not the delivery ID header. The sender's own
retries keep the same ID, so they are deduplicated. But anyone holding a copy of a signed request
can resend it with a different ID: it passes verification and runs the handler again. And a signed
request sent first under a known ID makes the real delivery with that ID fail
hono-idempotency's fingerprint check. Neither provider signs a timestamp, so this replay risk
exists without `webhookId` too. If it matters, also deduplicate on an ID inside the signed body
(such as the resource's own ID), keep the secret private, and rotate it if a signed request leaks.

Keep idempotency records at least as long as the sender retries. hono-idempotency keeps records for
24 hours by default, while Stripe retries for up to 3 days.

## Error helpers

When you wrap the middleware or build a higher-level handler, these helpers build
`WebhookVerifyError` objects in the same format as the middleware's own errors:

```ts
import { invalidSignature } from "hono-webhook-verify";

const error = invalidSignature("HMAC mismatch");
// {
//   type: "https://hono-webhook-verify.dev/errors/invalid-signature",
//   title: "Webhook signature verification failed",
//   status: 401,
//   detail: "HMAC mismatch",
// }
```

| Helper | Status | Use when |
| --- | --- | --- |
| `missingSignature(detail)` | 401 | The signature header is absent |
| `invalidSignature(detail)` | 401 | The HMAC or Ed25519 check fails |
| `timestampExpired(detail)` | 401 | The replay window is exceeded |
| `bodyReadFailed(detail)` | 400 | The request body could not be read |

## One endpoint for several providers

`detectProvider(headers)` names the sender from its signature header, or returns `null`:

```ts
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { detectProvider, webhookVerify, type WebhookVerifyVariables } from "hono-webhook-verify";
import { github } from "hono-webhook-verify/providers/github";
import { stripe } from "hono-webhook-verify/providers/stripe";

const verifiers = {
	stripe: webhookVerify({ provider: stripe({ secret: env.STRIPE_WEBHOOK_SECRET }) }),
	github: webhookVerify({ provider: github({ secret: env.GITHUB_WEBHOOK_SECRET }) }),
};

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post(
	"/webhooks",
	(c, next) => {
		const name = detectProvider(c.req.raw.headers);
		if (name !== "stripe" && name !== "github") {
			return c.json({ error: "Unknown webhook provider" }, 400);
		}
		return verifiers[name](c, next);
	},
	(c) => {
		console.log(`Received a ${c.get("webhookProvider")} webhook`);
		return c.json({ received: true });
	},
);
```

Build the middleware once, outside the request, as above.

## Runtimes

### Cloudflare Workers

Read secrets from the [importable `env`](https://developers.cloudflare.com/changelog/2025-03-17-importable-env/),
so the provider is created once:

```ts
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { webhookVerify, type WebhookVerifyVariables } from "hono-webhook-verify";
import { stripe } from "hono-webhook-verify/providers/stripe";

const app = new Hono<{ Variables: WebhookVerifyVariables }>();

app.post(
	"/webhooks/stripe",
	webhookVerify({ provider: stripe({ secret: env.STRIPE_WEBHOOK_SECRET }) }),
	(c) => c.json({ received: true }),
);

export default app;
```

### Deno

```ts no-check
import { Hono } from "npm:hono";
import { webhookVerify } from "npm:hono-webhook-verify";
import { github } from "npm:hono-webhook-verify/providers/github";

const app = new Hono();

app.post(
	"/webhooks/github",
	webhookVerify({ provider: github({ secret: Deno.env.get("GITHUB_WEBHOOK_SECRET")! }) }),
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

app.post(
	"/webhooks/github",
	webhookVerify({ provider: github({ secret: Bun.env.GITHUB_WEBHOOK_SECRET }) }),
	(c) => c.json({ received: true }),
);

export default app;
```

## Troubleshooting

**Every signature fails**

- Check the secret format. Stripe secrets start with `whsec_`. Standard Webhooks secrets are base64,
  with an optional `whsec_` prefix. Discord needs the hex-encoded Ed25519 public key.
- Don't read the body before the middleware. `webhookVerify` reads `c.req.text()` itself; if another
  middleware consumed or changed the body first, it no longer matches the signature.
- Look for a trailing newline or space in the secret from your `.env` file.

**Timestamp expired**

- Keep the server clock in sync (NTP). Stripe, Slack and Standard Webhooks sign a timestamp and
  reject anything outside `tolerance` (300 seconds by default).
- If your pipeline is slow, raise `tolerance`: `stripe({ secret, tolerance: 600 })`.

**`<provider>: secret must not be empty`**

The environment variable is missing or empty where the provider is created.

**Twilio fails in production only**

Twilio signs the full URL, including the scheme and host. Behind a reverse proxy, `c.req.url` can
say `http://` when Twilio called `https://`. Make sure the proxy sets `X-Forwarded-Proto` and that
your app rebuilds the public URL.

## Security notes

- Signatures are decoded to bytes and compared in constant time (`crypto.subtle.timingSafeEqual`
  when the runtime has it, an XOR loop otherwise).
- Providers that sign a timestamp (Stripe, Slack, Standard Webhooks) reject old signatures to stop
  replays. See [`webhookId` and replay](#webhookid-and-replay) for the others.
- Discord uses Ed25519 through `crypto.subtle.verify`.
