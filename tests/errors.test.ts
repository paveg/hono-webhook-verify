import { describe, expect, it } from "vitest";

import {
	bodyReadFailed,
	invalidSignature,
	missingSignature,
	payloadTooLarge,
	timestampExpired,
} from "../src/errors.js";

describe("error constructors", () => {
	it("each constructor returns its full problem detail", () => {
		expect(missingSignature("d")).toEqual({
			type: "https://hono-webhook-verify.dev/errors/missing-signature",
			title: "Missing webhook signature",
			status: 401,
			detail: "d",
		});
		expect(timestampExpired("d")).toEqual({
			type: "https://hono-webhook-verify.dev/errors/timestamp-expired",
			title: "Webhook timestamp expired",
			status: 401,
			detail: "d",
		});
	});

	it("bodyReadFailed returns RFC 9457 problem detail", () => {
		const error = bodyReadFailed("Could not read the request body");
		expect(error).toEqual({
			type: "https://hono-webhook-verify.dev/errors/body-read-failed",
			title: "Failed to read request body",
			status: 400,
			detail: "Could not read the request body",
		});
	});

	it("payloadTooLarge returns a 413 problem detail", () => {
		const error = payloadTooLarge("too big");
		expect(error).toEqual({
			type: "https://hono-webhook-verify.dev/errors/payload-too-large",
			title: "Request body too large",
			status: 413,
			detail: "too big",
		});
	});

	it("missingSignature returns 401 with correct type", () => {
		const error = missingSignature("sig missing");
		expect(error.status).toBe(401);
		expect(error.type).toContain("missing-signature");
	});

	it("invalidSignature returns 401 with correct type", () => {
		const error = invalidSignature("sig invalid");
		expect(error.status).toBe(401);
		expect(error.type).toContain("invalid-signature");
	});

	it("timestampExpired returns 401 with correct type", () => {
		const error = timestampExpired("ts expired");
		expect(error.status).toBe(401);
		expect(error.type).toContain("timestamp-expired");
	});
});
