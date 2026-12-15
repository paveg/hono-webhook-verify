import { describe, expect, it } from "vitest";

import { hmac, toBase64, toHex } from "../../src/crypto.js";
import { discord } from "../../src/providers/discord.js";
import { github } from "../../src/providers/github.js";
import { stringField } from "../../src/providers/id.js";
import { line } from "../../src/providers/line.js";
import { shopify } from "../../src/providers/shopify.js";
import { slack } from "../../src/providers/slack.js";
import { standardWebhooks } from "../../src/providers/standard-webhooks.js";
import { stripe } from "../../src/providers/stripe.js";
import { twilio } from "../../src/providers/twilio.js";
import {
	generateGitHubSignature,
	generateSlackSignature,
	generateStandardWebhooksSignature,
	generateStripeSignature,
} from "../helpers/signatures.js";

const BODY = '{"id":"evt_1"}';

describe("provider names", () => {
	it("each provider reports its own name", () => {
		const b64 = btoa(String.fromCharCode(...new Uint8Array(32).fill(1)));
		expect(
			[
				discord({ publicKey: "00".repeat(32) }),
				github({ secret: "s" }),
				line({ channelSecret: "s" }),
				shopify({ secret: "s" }),
				slack({ signingSecret: "s" }),
				standardWebhooks({ secret: `whsec_${b64}` }),
				stripe({ secret: "s" }),
				twilio({ authToken: "s" }),
			].map((p) => p.name),
		).toEqual([
			"discord",
			"github",
			"line",
			"shopify",
			"slack",
			"standard-webhooks",
			"stripe",
			"twilio",
		]);
	});
});

describe("signature prefixes", () => {
	it("github rejects a valid digest under another 7-character prefix", async () => {
		const valid = await generateGitHubSignature(BODY, "s");
		const result = await github({ secret: "s" }).verify({
			rawBody: BODY,
			headers: new Headers({ "X-Hub-Signature-256": valid.replace("sha256=", "sha512=") }),
		});
		expect(result).toEqual({ valid: false, reason: "invalid-signature" });
	});

	it("slack rejects a valid digest under another version prefix", async () => {
		const { signature, timestamp } = await generateSlackSignature(BODY, "s");
		const result = await slack({ signingSecret: "s" }).verify({
			rawBody: BODY,
			headers: new Headers({
				"X-Slack-Signature": signature.replace("v0=", "v1="),
				"X-Slack-Request-Timestamp": String(timestamp),
			}),
		});
		expect(result).toEqual({ valid: false, reason: "invalid-signature" });
	});

	it("standard-webhooks rejects a valid digest under another version prefix", async () => {
		const b64 = btoa(String.fromCharCode(...new Uint8Array(32).fill(1)));
		const { signature, timestamp } = await generateStandardWebhooksSignature(
			BODY,
			b64,
			"msg_1",
		);
		const result = await standardWebhooks({ secret: `whsec_${b64}` }).verify({
			rawBody: BODY,
			headers: new Headers({
				"webhook-id": "msg_1",
				"webhook-timestamp": String(timestamp),
				"webhook-signature": signature.replace("v1,", "v2,"),
			}),
		});
		expect(result).toEqual({ valid: false, reason: "invalid-signature" });
	});
});

describe("stripe header parsing", () => {
	const verify = (header: string) =>
		stripe({ secret: "s" }).verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});

	it("skips parts without '='", async () => {
		const { header } = await generateStripeSignature(BODY, "s");
		expect(await verify(`t1,${header}`)).toEqual({ valid: true });
	});

	it("trims spaces around keys and values", async () => {
		const { header } = await generateStripeSignature(BODY, "s");
		expect(await verify(header.replace(",", " , ").replace("=", " = "))).toEqual({
			valid: true,
		});
	});

	it("accepts any of several v1 signatures", async () => {
		const { header } = await generateStripeSignature(BODY, "s");
		expect(await verify(`${header},v1=${"0".repeat(64)}`)).toEqual({ valid: true });
	});
});

describe("twilio parameter order", () => {
	const URL = "https://example.com/hook";
	const sign = async (data: string) => toBase64(await hmac("SHA-1", "tok", data));
	const verify = async (rawBody: string, signature: string) =>
		twilio({ authToken: "tok" }).verify({
			rawBody,
			headers: new Headers({ "X-Twilio-Signature": signature }),
			url: URL,
		});

	it("sorts many keys by code unit order", async () => {
		const body = "k=1&j=2&i=3&h=4&g=5&f=6&e=7&d=8&c=9&b=10&a=11&B=12&Z=13";
		const signature = await sign(`${URL}B12Z13a11b10c9d8e7f6g5h4i3j2k1`);
		expect(await verify(body, signature)).toEqual({ valid: true });
	});

	it("sorts the values of a repeated key and drops repeats, like twilio-node", async () => {
		const body = "b=x&a=2&a=1&a=3&a=1&c=y";
		const signature = await sign(`${URL}a1a2a3bxcy`);
		expect(await verify(body, signature)).toEqual({ valid: true });
	});

	it("rejects a signature over repeated values in body order", async () => {
		const signature = await sign(`${URL}a2a1`);
		expect(await verify("a=2&a=1", signature)).toEqual({
			valid: false,
			reason: "invalid-signature",
		});
	});
});

describe("stringField", () => {
	it("returns only non-empty strings from objects", () => {
		expect(stringField({ id: "evt" }, "id")).toBe("evt");
		expect(stringField({ id: "" }, "id")).toBeUndefined();
		expect(stringField({ id: 1 }, "id")).toBeUndefined();
		expect(stringField(null, "id")).toBeUndefined();
		expect(stringField("id", "length")).toBeUndefined();
	});
});

describe("hex helpers", () => {
	it("toHex pads single digits", () => {
		expect(toHex(new Uint8Array([1, 0xab]).buffer)).toBe("01ab");
	});
});
