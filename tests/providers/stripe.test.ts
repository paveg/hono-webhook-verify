import { describe, expect, it } from "vitest";

import { stripe } from "../../src/providers/stripe.js";
import { EXPIRED_OFFSET_S } from "../helpers/constants.js";
import { generateStripeSignature } from "../helpers/signatures.js";

const SECRET = "whsec_test_secret";
const BODY = '{"type":"checkout.session.completed"}';

describe("stripe provider", () => {
	it("verifies valid signature", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, SECRET);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: true });
	});

	it("rejects tampered body", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, SECRET);
		const result = await provider.verify({
			rawBody: `${BODY}tampered`,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result.valid).toBe(false);
		expect(result.reason).toBe("invalid-signature");
	});

	it("rejects wrong secret", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, "wrong_secret");
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result.valid).toBe(false);
		expect(result.reason).toBe("invalid-signature");
	});

	it.each(["=,", "v1=,"])("parses a header of repeated %j pairs in linear time", async (pair) => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, SECRET);
		// 128 KB, the most header bytes Cloudflare Workers accepts. Copying the values for each
		// pair took 2 to 9 seconds.
		const headers = new Headers({
			"Stripe-Signature": pair.repeat(128_000 / pair.length) + header,
		});
		const start = performance.now();
		expect(await provider.verify({ rawBody: BODY, headers })).toEqual({ valid: true });
		expect(performance.now() - start).toBeLessThan(1000);
	});

	it("uses the first t when the header repeats it", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, SECRET);
		const verify = (value: string) =>
			provider.verify({
				rawBody: BODY,
				headers: new Headers({ "Stripe-Signature": value }),
			});
		expect(await verify(`${header},t=1`)).toEqual({ valid: true });
		expect((await verify(`t=1,${header}`)).valid).toBe(false);
	});

	it("rejects missing signature header", async () => {
		const provider = stripe({ secret: SECRET });
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers(),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("verifies empty body", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature("", SECRET);
		const result = await provider.verify({
			rawBody: "",
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: true });
	});

	it("verifies multibyte body", async () => {
		const provider = stripe({ secret: SECRET });
		const body = '{"message":"こんにちは世界"}';
		const { header } = await generateStripeSignature(body, SECRET);
		const result = await provider.verify({
			rawBody: body,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: true });
	});

	it("rejects expired timestamp", async () => {
		const provider = stripe({ secret: SECRET });
		const expired = Math.floor(Date.now() / 1000) - EXPIRED_OFFSET_S;
		const { header } = await generateStripeSignature(BODY, SECRET, expired);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: false, reason: "timestamp-expired" });
	});

	it("accepts timestamp at exactly the tolerance boundary", async () => {
		const provider = stripe({ secret: SECRET, tolerance: 60 });
		const exactlyAtBoundary = Math.floor(Date.now() / 1000) - 60;
		const { header } = await generateStripeSignature(BODY, SECRET, exactlyAtBoundary);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: true });
	});

	it("rejects with tolerance: 0 when timestamp is 1 second off", async () => {
		const provider = stripe({ secret: SECRET, tolerance: 0 });
		const oneSecAgo = Math.floor(Date.now() / 1000) - 1;
		const { header } = await generateStripeSignature(BODY, SECRET, oneSecAgo);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: false, reason: "timestamp-expired" });
	});

	it("respects custom tolerance", async () => {
		const provider = stripe({ secret: SECRET, tolerance: 60 });
		const twoMinAgo = Math.floor(Date.now() / 1000) - 120;
		const { header } = await generateStripeSignature(BODY, SECRET, twoMinAgo);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: false, reason: "timestamp-expired" });
	});

	it("rejects non-numeric timestamp", async () => {
		const provider = stripe({ secret: SECRET });
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({
				"Stripe-Signature": "t=abc,v1=fakesig",
			}),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("rejects zero timestamp", async () => {
		const provider = stripe({ secret: SECRET });
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({
				"Stripe-Signature": "t=0,v1=fakesig",
			}),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("rejects negative timestamp", async () => {
		const provider = stripe({ secret: SECRET });
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({
				"Stripe-Signature": "t=-100,v1=fakesig",
			}),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("throws on empty secret", () => {
		expect(() => stripe({ secret: "" })).toThrow("secret must not be empty");
	});

	it("rejects empty signature value (v1=)", async () => {
		const provider = stripe({ secret: SECRET });
		const ts = Math.floor(Date.now() / 1000);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": `t=${ts},v1=` }),
		});
		expect(result).toEqual({ valid: false, reason: "invalid-signature" });
	});

	it("rejects malformed header without t= or v1=", async () => {
		const provider = stripe({ secret: SECRET });
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": "invalid_header_format" }),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("rejects future timestamp beyond tolerance", async () => {
		const provider = stripe({ secret: SECRET, tolerance: 60 });
		const future = Math.floor(Date.now() / 1000) + 120;
		const { header } = await generateStripeSignature(BODY, SECRET, future);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": header }),
		});
		expect(result).toEqual({ valid: false, reason: "timestamp-expired" });
	});

	it("rejects header with v2= only (no v1= signatures)", async () => {
		const provider = stripe({ secret: SECRET });
		const ts = Math.floor(Date.now() / 1000);
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": `t=${ts},v2=somesig` }),
		});
		expect(result).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("accepts when first v1 is wrong but second v1 is valid (key rotation)", async () => {
		const provider = stripe({ secret: SECRET });
		const { header } = await generateStripeSignature(BODY, SECRET);
		// Extract t= and v1= from valid header, prepend a bad v1
		const parts = header.split(",");
		const tPart = parts[0]; // t=...
		const validV1 = parts[1]; // v1=...
		const rotatedHeader = `${tPart},v1=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef,${validV1}`;
		const result = await provider.verify({
			rawBody: BODY,
			headers: new Headers({ "Stripe-Signature": rotatedHeader }),
		});
		expect(result).toEqual({ valid: true });
	});

	it("S1: header keys named like Object.prototype members do not throw", async () => {
		const provider = stripe({ secret: SECRET });
		for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
			const result = await provider.verify({
				rawBody: "{}",
				headers: new Headers({ "Stripe-Signature": `${key}=x` }),
			});
			expect(result).toEqual({ valid: false, reason: "missing-signature" });
		}
	});
});
