import { fromBase64, hmac, timingSafeEqual } from "../crypto.js";
import type { WebhookProvider } from "./types.js";

export interface TwilioOptions {
	authToken: string;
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
