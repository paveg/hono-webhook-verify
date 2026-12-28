// Needs `pnpm build`. Loads the published entry points (CJS and ESM) by package name and runs real
// requests through each: the vitest suite imports src, so it cannot see a packaging mistake.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { describe, test } from "node:test";

import { Hono } from "hono";

const require = createRequire(import.meta.url);
const loaders = {
	cjs: async (subpath) => require(`hono-webhook-verify${subpath}`),
	esm: async (subpath) => import(`hono-webhook-verify${subpath}`),
};

const PROVIDERS = [
	["/providers/stripe", "stripe"],
	["/providers/github", "github"],
	["/providers/slack", "slack"],
	["/providers/shopify", "shopify"],
	["/providers/twilio", "twilio"],
	["/providers/line", "line"],
	["/providers/discord", "discord"],
	["/providers/standard-webhooks", "standardWebhooks"],
];

for (const [format, load] of Object.entries(loaders)) {
	describe(`${format}: the built package`, () => {
		test("exports a provider factory from every provider subpath", async () => {
			for (const [subpath, name] of PROVIDERS) {
				assert.equal(typeof (await load(subpath))[name], "function", `${subpath} ${name}`);
			}
		});

		test("accepts a signed webhook and answers 401 to a tampered body", async () => {
			const { webhookVerify } = await load("");
			const { github } = await load("/providers/github");
			const app = new Hono();
			app.use("/webhook", webhookVerify({ provider: github({ secret: "s3cret" }) }));
			app.post("/webhook", (c) => c.json(c.get("webhookPayload")));
			const signature = createHmac("sha256", "s3cret").update('{"a":1}').digest("hex");
			const post = (body) =>
				app.request("/webhook", {
					method: "POST",
					headers: { "X-Hub-Signature-256": `sha256=${signature}` },
					body,
				});

			const ok = await post('{"a":1}');
			assert.equal(ok.status, 200);
			assert.deepEqual(await ok.json(), { a: 1 });

			const tampered = await post('{"a":2}');
			assert.equal(tampered.status, 401);
			assert.match(tampered.headers.get("Content-Type"), /^application\/problem\+json/);
		});
	});
}
