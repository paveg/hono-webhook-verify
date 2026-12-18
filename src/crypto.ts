const encoder = new TextEncoder();

/** Compute HMAC signature using Web Crypto API */
export async function hmac(
	algorithm: "SHA-256" | "SHA-1",
	secret: string | ArrayBuffer,
	data: string,
): Promise<ArrayBuffer> {
	const keyData = typeof secret === "string" ? encoder.encode(secret) : secret;
	const key = await crypto.subtle.importKey(
		"raw",
		keyData,
		{ name: "HMAC", hash: algorithm },
		// mutator-disable-next-line BooleanLiteral: equivalent, the key is never exported
		false,
		["sign"],
	);
	return crypto.subtle.sign("HMAC", key, encoder.encode(data));
}

const HEX_TABLE = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

/** Convert ArrayBuffer to hex string */
export function toHex(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	let hex = "";
	for (let i = 0; i < bytes.length; i++) {
		hex += HEX_TABLE[bytes[i]];
	}
	return hex;
}

// charCode → nibble value; -1 for invalid characters
const HEX_NIBBLE = new Int8Array(128).fill(-1);
for (let i = 0; i < 10; i++) HEX_NIBBLE[0x30 + i] = i; // '0'-'9'
for (let i = 0; i < 6; i++) {
	HEX_NIBBLE[0x41 + i] = 10 + i; // 'A'-'F'
	HEX_NIBBLE[0x61 + i] = 10 + i; // 'a'-'f'
}

/** Decode a hex string into an ArrayBuffer. Returns null for invalid input. */
export function fromHex(hex: string): ArrayBuffer | null {
	const len = hex.length;
	if (len % 2 !== 0) return null;
	const bytes = new Uint8Array(len >>> 1);
	for (const j of bytes.keys()) {
		const c1 = hex.charCodeAt(2 * j);
		const c2 = hex.charCodeAt(2 * j + 1);
		if (c1 >= 128 || c2 >= 128) return null;
		const hi = HEX_NIBBLE[c1];
		const lo = HEX_NIBBLE[c2];
		if (hi === -1 || lo === -1) return null;
		bytes[j] = (hi << 4) | lo;
	}
	return bytes.buffer;
}

/** Convert ArrayBuffer to base64 string */
export function toBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	return btoa(String.fromCharCode(...bytes));
}

/** Decode a base64 string into an ArrayBuffer. Returns null for invalid input. */
export function fromBase64(b64: string): ArrayBuffer | null {
	try {
		return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer;
	} catch {
		return null;
	}
}

function bytesOf(value: ArrayBuffer | ArrayBufferView): Uint8Array {
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	if (ArrayBuffer.isView(value)) {
		return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
	}
	throw new TypeError("timingSafeEqual: arguments must be ArrayBuffers or ArrayBuffer views");
}

/**
 * Constant-time comparison of two byte sequences, such as HMAC outputs.
 *
 * Uses the runtime's native implementation where there is one (Cloudflare
 * Workers); elsewhere an XOR accumulator with no early exit. Throws a TypeError
 * on anything that is not bytes, such as a hex or base64 string.
 */
export function timingSafeEqual(
	a: ArrayBuffer | ArrayBufferView,
	b: ArrayBuffer | ArrayBufferView,
): boolean {
	const viewA = bytesOf(a);
	const viewB = bytesOf(b);
	if (viewA.byteLength !== viewB.byteLength) {
		return false;
	}
	const subtle = crypto.subtle as typeof crypto.subtle & {
		timingSafeEqual?: (a: ArrayBufferView, b: ArrayBufferView) => boolean;
	};
	if (typeof subtle.timingSafeEqual === "function") {
		return subtle.timingSafeEqual(viewA, viewB);
	}
	let diff = 0;
	for (const [i, byte] of viewA.entries()) {
		diff |= byte ^ viewB[i];
	}
	return diff === 0;
}
