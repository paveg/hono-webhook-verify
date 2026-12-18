import { fromBase64, hmac, timingSafeEqual } from "../crypto.js";
import type { WebhookProvider } from "./types.js";

export interface TwilioOptions {
	authToken: string;
}

// Twilio requests carry a few dozen parameters. Parsing and sorting is done before the
// signature can be checked, so an unsigned body with ~700k keys would cost about a second.
const MAX_PARAMS = 1000;

/** True when `body` has more than `max` "&"-separated parameters; stops counting there. */
function hasMoreParamsThan(body: string, max: number): boolean {
	let count = 1;
	for (let i = body.indexOf("&"); i !== -1; i = body.indexOf("&", i + 1)) {
		if (++count > max) return true;
	}
	return false;
}

export function twilio(options: TwilioOptions): WebhookProvider {
	const { authToken } = options;

	if (!authToken) {
		throw new Error("twilio: authToken must not be empty");
	}

	return {
		name: "twilio",
		async verify({ rawBody, headers, url }) {
			const signature = headers.get("X-Twilio-Signature");
			if (!signature) {
				return { valid: false, reason: "missing-signature" };
			}

			if (!url) {
				return { valid: false, reason: "invalid-signature" };
			}

			if (hasMoreParamsThan(rawBody, MAX_PARAMS)) {
				return { valid: false, reason: "invalid-signature" };
			}

			// Twilio signs the URL, then each key in sorted order followed by its values, sorted and
			// with repeats removed (twilio-node's getExpectedTwilioSignature).
			const values = new Map<string, Set<string>>();
			new URLSearchParams(rawBody).forEach((value, key) => {
				const set = values.get(key) ?? new Set<string>();
				values.set(key, set.add(value));
			});
			let dataToSign = url;
			for (const key of [...values.keys()].sort()) {
				for (const value of [...(values.get(key) as Set<string>)].sort()) {
					dataToSign += key + value;
				}
			}

			const expected = await hmac("SHA-1", authToken, dataToSign);

			// Decode the attacker-supplied base64 value to raw bytes so the
			// comparison happens in the byte domain using the native runtime path.
			const received = fromBase64(signature);
			if (received === null || !timingSafeEqual(expected, received)) {
				return { valid: false, reason: "invalid-signature" };
			}

			return { valid: true };
		},
	};
}
