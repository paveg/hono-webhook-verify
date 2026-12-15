import type { Context } from "hono";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { webhookVerify } from "../src/middleware.js";
import { github } from "../src/providers/github.js";
import { stripe } from "../src/providers/stripe.js";
import type { WebhookVerifyVariables } from "../src/types.js";
import { EXPIRED_OFFSET_S } from "./helpers/constants.js";
import { generateGitHubSignature, generateStripeSignature } from "./helpers/signatures.js";

const GITHUB_SECRET = "gh_test_secret";
const STRIPE_SECRET = "whsec_test_secret";
const BODY = '{"event":"test"}';

function createGitHubApp(handler?: (c: Context) => Response | Promise<Response>) {
	const app = new Hono<{ Variables: WebhookVerifyVariables }>();
	app.post(
		"/webhook",
		webhookVerify({ provider: github({ secret: GITHUB_SECRET }) }),
		handler ?? ((c) => c.json({ ok: true })),
	);
	return app;
}

async function githubRequest(
	app: Hono<{ Variables: WebhookVerifyVariables }>,
	headers?: Record<string, string>,
): Promise<Response> {
	const signature = await generateGitHubSignature(BODY, GITHUB_SECRET);
	return app.request("/webhook", {
		method: "POST",
		body: BODY,
		headers: { "X-Hub-Signature-256": signature, ...headers },
	});
}

function createStripeApp() {
	const app = new Hono<{ Variables: WebhookVerifyVariables }>();
	app.post("/webhook", webhookVerify({ provider: stripe({ secret: STRIPE_SECRET }) }), (c) =>
		c.json({ ok: true }),
	);
	return app;
}

describe("webhookVerify middleware", () => {
	it("M1: passes valid signature and returns handler response", async () => {
		const app = createGitHubApp();
		const res = await githubRequest(app);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true });
	});

	it("M2: rejects invalid signature with 401", async () => {
		const app = createGitHubApp();
		const signature = await generateGitHubSignature(BODY, "wrong_secret");
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
			headers: { "X-Hub-Signature-256": signature },
		});
		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.title).toBeDefined();
		expect(body.type).toContain("invalid-signature");
	});

	it("M3: rejects missing signature header with 401", async () => {
		const app = createGitHubApp();
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
		});
		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.type).toContain("missing-signature");
	});

	it("M4: rejects expired timestamp with 401 (Stripe)", async () => {
		const app = createStripeApp();
		const sixMinAgo = Math.floor(Date.now() / 1000) - EXPIRED_OFFSET_S;
		const { header } = await generateStripeSignature(BODY, STRIPE_SECRET, sixMinAgo);
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
			headers: { "Stripe-Signature": header },
		});
		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.type).toContain("timestamp-expired");
	});

	it("M5: sets webhookRawBody on context", async () => {
		const app = createGitHubApp((c) => c.text(c.get("webhookRawBody")));
		const res = await githubRequest(app);
		expect(res.status).toBe(200);
		expect(await res.text()).toBe(BODY);
	});

	it("M6: sets webhookPayload on context as parsed JSON", async () => {
		const app = createGitHubApp((c) => c.json(c.get("webhookPayload")));
		const res = await githubRequest(app);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ event: "test" });
	});

	it("M7: sets webhookProvider on context", async () => {
		const app = createGitHubApp((c) => c.text(c.get("webhookProvider")));
		const res = await githubRequest(app);
		expect(res.status).toBe(200);
		expect(await res.text()).toBe("github");
	});

	it("M8: error detail contains human-readable message, not reason code", async () => {
		const app = createGitHubApp();
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
		});
		const body = await res.json();
		expect(body.detail).not.toBe("missing-signature");
		expect(body.detail).toContain("missing");
	});

	it("M9: sets webhookPayload to null for non-JSON body", async () => {
		const nonJsonBody = "not-json-content";
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post("/webhook", webhookVerify({ provider: github({ secret: GITHUB_SECRET }) }), (c) =>
			c.json({ payload: c.get("webhookPayload") }),
		);
		const signature = await generateGitHubSignature(nonJsonBody, GITHUB_SECRET);
		const res = await app.request("/webhook", {
			method: "POST",
			body: nonJsonBody,
			headers: { "X-Hub-Signature-256": signature },
		});
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.payload).toBeNull();
	});

	it("M10: custom onError returns custom response", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post(
			"/webhook",
			webhookVerify({
				provider: github({ secret: GITHUB_SECRET }),
				onError: (error, c) => c.json({ custom: true, reason: error.detail }, 403),
			}),
			(c) => c.json({ ok: true }),
		);
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
		});
		expect(res.status).toBe(403);
		const body = await res.json();
		expect(body.custom).toBe(true);
	});

	it("M11: returns 400 when body read fails", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post("/webhook", webhookVerify({ provider: github({ secret: GITHUB_SECRET }) }), (c) =>
			c.json({ ok: true }),
		);
		// Create a request whose body stream has already been consumed
		const original = new Request("http://localhost/webhook", {
			method: "POST",
			body: BODY,
		});
		// Consume the body so .text() rejects on second read
		await original.text();
		const res = await app.fetch(original);
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.type).toContain("body-read-failed");
	});

	it("M12: falls back to invalid-signature when provider returns no reason", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post(
			"/webhook",
			webhookVerify({
				provider: {
					name: "test",
					verify: async () => ({ valid: false }),
				},
			}),
			(c) => c.json({ ok: true }),
		);
		const res = await app.request("/webhook", { method: "POST", body: BODY });
		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.type).toContain("invalid-signature");
	});

	it("M13: uses fallback detail for unknown reason codes", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post(
			"/webhook",
			webhookVerify({
				provider: {
					name: "test",
					verify: async () => ({
						valid: false,
						reason: "custom-error" as "invalid-signature",
					}),
				},
			}),
			(c) => c.json({ ok: true }),
		);
		const res = await app.request("/webhook", { method: "POST", body: BODY });
		expect(res.status).toBe(401);
		const body = await res.json();
		expect(body.detail).toBe("Signature verification failed");
	});

	it("M14: fallback error response includes charset=utf-8", async () => {
		const app = createGitHubApp();
		const res = await app.request("/webhook", {
			method: "POST",
			body: BODY,
		});
		expect(res.status).toBe(401);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");
	});

	it("M15: body read failure triggers onError callback", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post(
			"/webhook",
			webhookVerify({
				provider: github({ secret: GITHUB_SECRET }),
				onError: (error, c) => c.json({ custom: true, title: error.title }, 422),
			}),
			(c) => c.json({ ok: true }),
		);
		const original = new Request("http://localhost/webhook", {
			method: "POST",
			body: BODY,
		});
		await original.text();
		const res = await app.fetch(original);
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.custom).toBe(true);
		expect(body.title).toBe("Failed to read request body");
	});
	it("M16: maps each failure reason to its detail message", async () => {
		const details: Record<string, string> = {};
		for (const reason of [
			"missing-signature",
			"invalid-signature",
			"timestamp-expired",
		] as const) {
			const app = new Hono<{ Variables: WebhookVerifyVariables }>();
			app.post(
				"/webhook",
				webhookVerify({
					provider: { name: "test", verify: async () => ({ valid: false, reason }) },
					onError: (error, c) => c.json(error, 401),
				}),
				(c) => c.json({ ok: true }),
			);
			const res = await app.request("/webhook", { method: "POST", body: BODY });
			details[reason] = (await res.json()).detail;
		}
		expect(details).toEqual({
			"missing-signature": "Required webhook signature header is missing",
			"invalid-signature": "Signature verification failed",
			"timestamp-expired": "Webhook timestamp is outside the allowed tolerance",
		});
	});

	it("M17: body read failure has its detail message", async () => {
		const app = new Hono<{ Variables: WebhookVerifyVariables }>();
		app.post(
			"/webhook",
			webhookVerify({
				provider: github({ secret: GITHUB_SECRET }),
				onError: (error, c) => c.json(error, 400),
			}),
			(c) => c.json({ ok: true }),
		);
		const original = new Request("http://localhost/webhook", { method: "POST", body: BODY });
		await original.text();
		const res = await app.fetch(original);
		expect((await res.json()).detail).toBe("Could not read the request body");
	});

	it("M18: waits for an async handler before responding", async () => {
		const app = createGitHubApp(async (c) => {
			await new Promise((r) => setTimeout(r, 5));
			return c.text("late");
		});
		const res = await githubRequest(app);
		expect(res.status).toBe(200);
		expect(await res.text()).toBe("late");
	});
});
