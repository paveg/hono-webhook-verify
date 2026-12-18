import { describe, expect, it } from "vitest";

import { discord } from "../src/providers/discord.js";
import { slack } from "../src/providers/slack.js";
import { standardWebhooks } from "../src/providers/standard-webhooks.js";
import { stripe } from "../src/providers/stripe.js";
import { validateTimestamp } from "../src/timestamp.js";

describe("validateTimestamp", () => {
	it("returns null for a valid current timestamp", () => {
		const now = String(Math.floor(Date.now() / 1000));
		expect(validateTimestamp(now, 300)).toBeNull();
	});

	it("returns missing-signature for NaN", () => {
		expect(validateTimestamp("abc", 300)).toEqual({
			valid: false,
			reason: "missing-signature",
		});
	});

	it("returns missing-signature for zero", () => {
		expect(validateTimestamp("0", 300)).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("returns missing-signature for negative", () => {
		expect(validateTimestamp("-1", 300)).toEqual({ valid: false, reason: "missing-signature" });
	});

	it("returns missing-signature for Infinity", () => {
		expect(validateTimestamp("Infinity", 300)).toEqual({
			valid: false,
			reason: "missing-signature",
		});
	});

	it("returns timestamp-expired for old timestamp", () => {
		const old = String(Math.floor(Date.now() / 1000) - 600);
		expect(validateTimestamp(old, 300)).toEqual({ valid: false, reason: "timestamp-expired" });
	});

	it("returns timestamp-expired for future timestamp beyond tolerance", () => {
		const future = String(Math.floor(Date.now() / 1000) + 600);
		expect(validateTimestamp(future, 300)).toEqual({
			valid: false,
			reason: "timestamp-expired",
		});
	});

	it("returns null at exactly the tolerance boundary", () => {
		const boundary = String(Math.floor(Date.now() / 1000) - 300);
		expect(validateTimestamp(boundary, 300)).toBeNull();
	});
});

describe("tolerance option", () => {
	const factories: [string, (tolerance: number) => unknown][] = [
		["stripe", (tolerance) => stripe({ secret: "s", tolerance })],
		["slack", (tolerance) => slack({ signingSecret: "s", tolerance })],
		["standard-webhooks", (tolerance) => standardWebhooks({ secret: "whsec_AAAA", tolerance })],
		["discord", (tolerance) => discord({ publicKey: "00".repeat(32), tolerance })],
	];

	it.each(factories)(
		"TS1: %s throws on a tolerance that is not a non-negative number",
		(name, make) => {
			for (const tolerance of [Number.NaN, -1, Number.NEGATIVE_INFINITY, "300"]) {
				expect(() => make(tolerance as number)).toThrow(
					`${name}: tolerance must be a non-negative number`,
				);
			}
			expect(() => make(0)).not.toThrow();
			expect(() => make(Number.POSITIVE_INFINITY)).not.toThrow();
		},
	);
});
