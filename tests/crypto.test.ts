import { describe, expect, it, vi } from "vitest";

import { fromBase64, fromHex, hmac, timingSafeEqual, toBase64, toHex } from "../src/crypto.js";

describe("hmac", () => {
	it("computes HMAC-SHA256 and returns correct hex", async () => {
		const result = toHex(await hmac("SHA-256", "secret", "message"));
		// echo -n "message" | openssl dgst -sha256 -hmac "secret"
		expect(result).toBe("8b5f48702995c1598c573db1e21866a9b825d4a794d169d7060a03605796360b");
	});

	it("computes HMAC-SHA1 and returns correct base64", async () => {
		const result = toBase64(await hmac("SHA-1", "secret", "message"));
		// echo -n "message" | openssl dgst -sha1 -hmac "secret" -binary | base64
		expect(result).toBe("DK9kn+7klT2Hv5A6wRdsReAo3xY=");
	});

	it("handles empty data", async () => {
		const hex = toHex(await hmac("SHA-256", "secret", ""));
		expect(hex).toHaveLength(64);
	});

	it("handles UTF-8 data", async () => {
		const hex = toHex(await hmac("SHA-256", "secret", "こんにちは"));
		expect(hex).toHaveLength(64);
	});

	it("accepts an ArrayBuffer secret", async () => {
		const keyBytes = new TextEncoder().encode("secret").buffer;
		const hex = toHex(await hmac("SHA-256", keyBytes as ArrayBuffer, "message"));
		expect(hex).toBe("8b5f48702995c1598c573db1e21866a9b825d4a794d169d7060a03605796360b");
	});
});

describe("toHex", () => {
	it("converts ArrayBuffer to hex string", () => {
		const buffer = new Uint8Array([0x00, 0xff, 0x0a, 0xab]).buffer;
		expect(toHex(buffer)).toBe("00ff0aab");
	});

	it("handles empty buffer", () => {
		expect(toHex(new ArrayBuffer(0))).toBe("");
	});
});

describe("fromHex", () => {
	it("decodes a valid hex string", () => {
		const buf = fromHex("00ff0aab") as ArrayBuffer;
		expect(new Uint8Array(buf)).toEqual(new Uint8Array([0x00, 0xff, 0x0a, 0xab]));
	});

	it("returns null for odd-length input", () => {
		expect(fromHex("abc")).toBeNull();
	});

	it("returns null for non-hex characters", () => {
		expect(fromHex("zz")).toBeNull();
	});

	it("returns null for non-ASCII characters (charCode >= 128)", () => {
		expect(fromHex("café")).toBeNull();
		expect(fromHex("ff\u0080ff")).toBeNull();
		expect(fromHex("\u00e9\u00e9")).toBeNull();
	});

	it("returns null for a non-ASCII character in either position of a pair", () => {
		// Even lengths, so the length check cannot be what rejects them.
		expect(fromHex("ff\u0080f")).toBeNull();
		expect(fromHex("fff\u0080")).toBeNull();
		expect(fromHex("\u00e9f")).toBeNull();
	});

	it("returns null for a non-hex character in either position of a pair", () => {
		expect(fromHex("0g")).toBeNull();
		expect(fromHex("g0")).toBeNull();
		expect(fromHex("0G")).toBeNull();
		expect(fromHex("0:")).toBeNull();
		expect(fromHex("/0")).toBeNull();
		expect(fromHex("0@")).toBeNull();
	});

	it("decodes every hex digit in both cases", () => {
		const lower = fromHex("0123456789abcdef") as ArrayBuffer;
		const upper = fromHex("0123456789ABCDEF") as ArrayBuffer;
		const want = new Uint8Array([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef]);
		expect(new Uint8Array(lower)).toEqual(want);
		expect(new Uint8Array(upper)).toEqual(want);
	});

	it("handles empty string", () => {
		const buf = fromHex("") as ArrayBuffer;
		expect(buf.byteLength).toBe(0);
	});

	it("round-trips with toHex", async () => {
		const original = await hmac("SHA-256", "secret", "message");
		const hex = toHex(original);
		const decoded = fromHex(hex) as ArrayBuffer;
		expect(new Uint8Array(decoded)).toEqual(new Uint8Array(original));
	});
});

describe("toBase64", () => {
	it("converts ArrayBuffer to base64 string", () => {
		const buffer = new TextEncoder().encode("Hello").buffer;
		expect(toBase64(buffer)).toBe("SGVsbG8=");
	});

	it("handles empty buffer", () => {
		expect(toBase64(new ArrayBuffer(0))).toBe("");
	});
});

describe("fromBase64", () => {
	it("decodes a valid base64 string", () => {
		const buf = fromBase64("SGVsbG8=") as ArrayBuffer;
		expect(new TextDecoder().decode(buf)).toBe("Hello");
	});

	it("returns null for invalid base64", () => {
		expect(fromBase64("!!!")).toBeNull();
	});

	it("returns null for a non-ASCII character in either position of a pair", () => {
		// Even lengths, so the length check cannot be what rejects them.
		expect(fromHex("ff\u0080f")).toBeNull();
		expect(fromHex("fff\u0080")).toBeNull();
		expect(fromHex("\u00e9f")).toBeNull();
	});

	it("returns null for a non-hex character in either position of a pair", () => {
		expect(fromHex("0g")).toBeNull();
		expect(fromHex("g0")).toBeNull();
		expect(fromHex("0G")).toBeNull();
		expect(fromHex("0:")).toBeNull();
		expect(fromHex("/0")).toBeNull();
		expect(fromHex("0@")).toBeNull();
	});

	it("decodes every hex digit in both cases", () => {
		const lower = fromHex("0123456789abcdef") as ArrayBuffer;
		const upper = fromHex("0123456789ABCDEF") as ArrayBuffer;
		const want = new Uint8Array([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef]);
		expect(new Uint8Array(lower)).toEqual(want);
		expect(new Uint8Array(upper)).toEqual(want);
	});

	it("handles empty string", () => {
		const buf = fromBase64("") as ArrayBuffer;
		expect(buf.byteLength).toBe(0);
	});

	it("round-trips with toBase64", async () => {
		const original = await hmac("SHA-256", "secret", "message");
		const b64 = toBase64(original);
		const decoded = fromBase64(b64) as ArrayBuffer;
		expect(new Uint8Array(decoded)).toEqual(new Uint8Array(original));
	});
});

describe("timingSafeEqual", () => {
	it("returns true for identical buffers", async () => {
		const a = await hmac("SHA-256", "secret", "message");
		const b = await hmac("SHA-256", "secret", "message");
		expect(timingSafeEqual(a, b)).toBe(true);
	});

	it("returns false for different HMAC outputs", async () => {
		const a = await hmac("SHA-256", "secret", "message");
		const b = await hmac("SHA-256", "secret", "other");
		expect(timingSafeEqual(a, b)).toBe(false);
	});

	it("returns false for different byte lengths", async () => {
		const a = await hmac("SHA-256", "secret", "message");
		const b = await hmac("SHA-1", "secret", "message");
		expect(timingSafeEqual(a, b)).toBe(false);
	});

	it("C1: throws on values that are not bytes instead of comparing them as empty", () => {
		const call = (a: unknown, b: unknown) =>
			timingSafeEqual(a as ArrayBuffer, b as ArrayBuffer);
		expect(() => call("a", "b")).toThrow(
			new TypeError("timingSafeEqual: arguments must be ArrayBuffers or ArrayBuffer views"),
		);
		expect(() => call("deadbeef", new ArrayBuffer(0))).toThrow(TypeError);
		expect(() => call(new ArrayBuffer(0), undefined)).toThrow(TypeError);
	});

	it("C2: compares the bytes a view covers", () => {
		const a = new DataView(new Uint8Array([1, 2]).buffer);
		const b = new DataView(new Uint8Array([1, 3]).buffer);
		expect(timingSafeEqual(a, b)).toBe(false);
		expect(timingSafeEqual(a, new Uint8Array([1, 2]))).toBe(true);
		const offset = new Uint8Array([9, 1, 2]).subarray(1);
		expect(timingSafeEqual(offset, new Uint8Array([1, 2]).buffer)).toBe(true);
		expect(timingSafeEqual(offset, new Uint8Array([9, 1]).buffer)).toBe(false);
	});

	it("returns true for empty buffers", () => {
		expect(timingSafeEqual(new ArrayBuffer(0), new ArrayBuffer(0))).toBe(true);
	});

	it("returns false when buffers differ in the last byte only", () => {
		const a = new Uint8Array([0x00, 0x01, 0x02, 0xff]);
		const b = new Uint8Array([0x00, 0x01, 0x02, 0xfe]);
		expect(timingSafeEqual(a.buffer, b.buffer)).toBe(false);
	});

	it("does not short-circuit on length mismatch — returns false without leaking content", () => {
		// Verifies the length guard is present and returns false, not that it
		// runs in constant time (which cannot be asserted in JS).
		const a = new Uint8Array([0xaa, 0xbb]);
		const b = new Uint8Array([0xaa, 0xbb, 0xcc]);
		expect(timingSafeEqual(a.buffer, b.buffer)).toBe(false);
	});

	it("delegates to crypto.subtle.timingSafeEqual when available", () => {
		const originalSubtle = crypto.subtle;
		const mockTimingSafeEqual = vi.fn(() => true);
		Object.defineProperty(crypto, "subtle", {
			value: { ...originalSubtle, timingSafeEqual: mockTimingSafeEqual },
			configurable: true,
		});
		try {
			const a = new Uint8Array([1, 2]).buffer;
			const b = new Uint8Array([1, 2]).buffer;
			expect(timingSafeEqual(a, b)).toBe(true);
			expect(mockTimingSafeEqual).toHaveBeenCalledWith(new Uint8Array(a), new Uint8Array(b));
		} finally {
			Object.defineProperty(crypto, "subtle", {
				value: originalSubtle,
				configurable: true,
			});
		}
	});

	it("falls back to XOR comparator when crypto.subtle.timingSafeEqual is absent", () => {
		const originalSubtle = crypto.subtle;
		// Remove timingSafeEqual from subtle to exercise the XOR fallback
		const { ...subtleWithout } = originalSubtle as typeof originalSubtle & {
			timingSafeEqual?: unknown;
		};
		subtleWithout.timingSafeEqual = undefined;
		Object.defineProperty(crypto, "subtle", {
			value: subtleWithout,
			configurable: true,
		});
		try {
			const a = new Uint8Array([0xaa, 0xbb]).buffer;
			const b = new Uint8Array([0xaa, 0xbb]).buffer;
			expect(timingSafeEqual(a, b)).toBe(true);
			const c = new Uint8Array([0xaa, 0xbc]).buffer;
			expect(timingSafeEqual(a, c)).toBe(false);
		} finally {
			Object.defineProperty(crypto, "subtle", {
				value: originalSubtle,
				configurable: true,
			});
		}
	});
});
