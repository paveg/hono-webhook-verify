import { DEFAULT_TOLERANCE_S } from "../constants.js";
import { fromHex, hmac, timingSafeEqual } from "../crypto.js";
import { assertTolerance, validateTimestamp } from "../timestamp.js";
import { stringField } from "./id.js";
import type { WebhookProvider } from "./types.js";

export interface StripeOptions {
	secret: string;
	/** Timestamp tolerance in seconds (default: 300 = 5 minutes) */
	tolerance?: number;
}

export function stripe(options: StripeOptions): WebhookProvider {
	const { secret, tolerance = DEFAULT_TOLERANCE_S } = options;
	assertTolerance("stripe", tolerance);

	if (!secret) {
		throw new Error("stripe: secret must not be empty");
	}

	return {
		name: "stripe",
		async verify({ rawBody, headers }) {
			const header = headers.get("Stripe-Signature");
			if (!header) {
				return { valid: false, reason: "missing-signature" };
			}

			// The first t and every v1, collected in one pass: this runs before the signature is
			// checked, on a header the sender controls.
			let timestamp: string | undefined;
			const signatures: string[] = [];
			for (const part of header.split(",")) {
				const idx = part.indexOf("=");
				if (idx === -1) continue;
				const key = part.slice(0, idx).trim();
				const value = part.slice(idx + 1).trim();
				if (key === "t") timestamp ??= value;
				else if (key === "v1") signatures.push(value);
			}

			if (!timestamp || signatures.length === 0) {
				return { valid: false, reason: "missing-signature" };
			}

			const tsError = validateTimestamp(timestamp, tolerance);
			if (tsError) return tsError;

			const payload = `${timestamp}.${rawBody}`;
			const expected = await hmac("SHA-256", secret, payload);

			// Decode each attacker-supplied hex signature to raw bytes and compare
			// in the byte domain so the runtime's native constant-time path is used.
			const matched = signatures.some((sig) => {
				const received = fromHex(sig);
				return received !== null && timingSafeEqual(expected, received);
			});

			if (!matched) {
				return { valid: false, reason: "invalid-signature" };
			}

			return { valid: true };
		},
		getId: ({ payload }) => stringField(payload, "id"),
	};
}
