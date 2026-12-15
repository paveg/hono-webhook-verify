import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { defineProvider } from "../src/define-provider.js";
import { webhookVerify } from "../src/middleware.js";
import { github } from "../src/providers/github.js";
import { shopify } from "../src/providers/shopify.js";
import { slack } from "../src/providers/slack.js";
import { standardWebhooks } from "../src/providers/standard-webhooks.js";
import { stripe } from "../src/providers/stripe.js";
import type { WebhookProvider } from "../src/providers/types.js";
import type { WebhookVerifyVariables } from "../src/types.js";
import {
	generateGitHubSignature,
	generateShopifySignature,
	generateSlackSignature,
	generateStandardWebhooksSignature,
	generateStripeSignature,
} from "./helpers/signatures.js";

function createApp(provider: WebhookProvider) {
	const app = new Hono<{ Variables: WebhookVerifyVariables }>();
	app.post("/webhook", webhookVerify({ provider }), (c) =>
		c.json({ id: c.get("webhookId") ?? null }),
	);
	return app;
}

async function idOf(res: Response): Promise<string | null> {
	expect(res.status).toBe(200);
	return ((await res.json()) as { id: string | null }).id;
}

describe("webhookId", () => {
	it("I1: stripe exposes the event id from the body", async () => {
		const body = '{"id":"evt_123","type":"checkout.session.completed"}';
		const { header } = await generateStripeSignature(body, "whsec_x");
		const res = await createApp(stripe({ secret: "whsec_x" })).request("/webhook", {
			method: "POST",
			body,
			headers: { "Stripe-Signature": header },
		});
		expect(await idOf(res)).toBe("evt_123");
	});

	it("I2: stripe leaves webhookId undefined when the body has no string id", async () => {
		const body = '{"id":42}';
		const { header } = await generateStripeSignature(body, "whsec_x");
		const res = await createApp(stripe({ secret: "whsec_x" })).request("/webhook", {
			method: "POST",
			body,
			headers: { "Stripe-Signature": header },
		});
		expect(await idOf(res)).toBeNull();
	});

	it("I3: github exposes the X-GitHub-Delivery header", async () => {
		const body = '{"action":"opened"}';
		const res = await createApp(github({ secret: "gh" })).request("/webhook", {
			method: "POST",
			body,
			headers: {
				"X-Hub-Signature-256": await generateGitHubSignature(body, "gh"),
				"X-GitHub-Delivery": "72d3162e-cc78-11e3-81ab-4c9367dc0958",
			},
		});
		expect(await idOf(res)).toBe("72d3162e-cc78-11e3-81ab-4c9367dc0958");
	});

	it("I4: shopify exposes the X-Shopify-Webhook-Id header", async () => {
		const body = '{"id":1}';
		const res = await createApp(shopify({ secret: "shp" })).request("/webhook", {
			method: "POST",
			body,
			headers: {
				"X-Shopify-Hmac-Sha256": await generateShopifySignature(body, "shp"),
				"X-Shopify-Webhook-Id": "b54557e4-bdd9-4b37-8a5f-bf7d70bcd043",
			},
		});
		expect(await idOf(res)).toBe("b54557e4-bdd9-4b37-8a5f-bf7d70bcd043");
	});

	it("I5: slack exposes event_id from an Events API body", async () => {
		const body = '{"type":"event_callback","event_id":"Ev123ABC","event":{"type":"message"}}';
		const { signature, timestamp } = await generateSlackSignature(body, "sl");
		const res = await createApp(slack({ signingSecret: "sl" })).request("/webhook", {
			method: "POST",
			body,
			headers: {
				"X-Slack-Signature": signature,
				"X-Slack-Request-Timestamp": String(timestamp),
			},
		});
		expect(await idOf(res)).toBe("Ev123ABC");
	});

	it("I6: slack leaves webhookId undefined for form-encoded slash commands", async () => {
		const body = "token=abc&command=%2Fweather";
		const { signature, timestamp } = await generateSlackSignature(body, "sl");
		const res = await createApp(slack({ signingSecret: "sl" })).request("/webhook", {
			method: "POST",
			body,
			headers: {
				"X-Slack-Signature": signature,
				"X-Slack-Request-Timestamp": String(timestamp),
			},
		});
		expect(await idOf(res)).toBeNull();
	});

	it("I7: standard webhooks exposes the webhook-id header", async () => {
		const secretBase64 = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
		const body = '{"type":"invoice.paid"}';
		const { signature, timestamp } = await generateStandardWebhooksSignature(
			body,
			secretBase64,
			"msg_abc",
		);
		const res = await createApp(standardWebhooks({ secret: `whsec_${secretBase64}` })).request(
			"/webhook",
			{
				method: "POST",
				body,
				headers: {
					"webhook-id": "msg_abc",
					"webhook-timestamp": String(timestamp),
					"webhook-signature": signature,
				},
			},
		);
		expect(await idOf(res)).toBe("msg_abc");
	});

	it("I8: defineProvider passes getId through", async () => {
		const custom = defineProvider<Record<string, never>>(() => ({
			name: "custom",
			async verify() {
				return { valid: true };
			},
			getId: ({ headers }) => headers.get("X-Custom-Id") ?? undefined,
		}));
		const res = await createApp(custom({})).request("/webhook", {
			method: "POST",
			body: "{}",
			headers: { "X-Custom-Id": "c-1" },
		});
		expect(await idOf(res)).toBe("c-1");
	});

	it("I9: a provider without getId leaves webhookId undefined", async () => {
		const provider: WebhookProvider = { name: "bare", verify: async () => ({ valid: true }) };
		const res = await createApp(provider).request("/webhook", { method: "POST", body: "{}" });
		expect(await idOf(res)).toBeNull();
	});

	it("I11: header-based providers return undefined when the header is absent", () => {
		const ctx = { headers: new Headers(), payload: null };
		const secret = `whsec_${btoa("k".repeat(32))}`;
		expect(github({ secret: "gh" }).getId?.(ctx)).toBeUndefined();
		expect(shopify({ secret: "shp" }).getId?.(ctx)).toBeUndefined();
		expect(standardWebhooks({ secret }).getId?.(ctx)).toBeUndefined();
	});

	it("I10: an empty id is treated as missing", async () => {
		const provider: WebhookProvider = {
			name: "empty",
			verify: async () => ({ valid: true }),
			getId: () => "",
		};
		const res = await createApp(provider).request("/webhook", { method: "POST", body: "{}" });
		expect(await idOf(res)).toBeNull();
	});

	it("I12: leaves a webhookId the app set earlier when the provider has no id", async () => {
		const bare: WebhookProvider = { name: "bare", verify: async () => ({ valid: true }) };
		const empty: WebhookProvider = { ...bare, name: "empty", getId: () => undefined };
		for (const provider of [bare, empty]) {
			const app = new Hono<{ Variables: WebhookVerifyVariables }>();
			app.post(
				"/webhook",
				async (c, next) => {
					c.set("webhookId", "mine-1");
					await next();
				},
				webhookVerify({ provider }),
				(c) => c.json({ id: c.get("webhookId") ?? null }),
			);
			const res = await app.request("/webhook", { method: "POST", body: "{}" });
			expect(await idOf(res)).toBe("mine-1");
		}
	});
});
