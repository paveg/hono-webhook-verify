import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

import { getHonoProblemDetails } from "./compat.js";
import { DEFAULT_MAX_REQUEST_BODY_SIZE } from "./constants.js";
import {
	bodyReadFailed,
	invalidSignature,
	missingSignature,
	payloadTooLarge,
	timestampExpired,
} from "./errors.js";
import type { VerifyFailureReason } from "./providers/types.js";
import type { WebhookVerifyError, WebhookVerifyOptions, WebhookVerifyVariables } from "./types.js";

async function errorResponse(error: WebhookVerifyError): Promise<Response> {
	const pd = await getHonoProblemDetails();
	if (pd) {
		return pd
			.problemDetails({
				type: error.type,
				title: error.title,
				status: error.status,
				detail: error.detail,
			})
			.getResponse();
	}
	return new Response(JSON.stringify(error), {
		status: error.status,
		headers: { "Content-Type": "application/problem+json; charset=utf-8" },
	});
}

// Signatures are checked over this text, re-encoded as UTF-8. Keeping a BOM and refusing
// invalid bytes (a TypeError, so a 400) makes that re-encoding equal the bytes received.
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Thrown by readBodyWithinLimit when the body is larger than the limit. */
class PayloadTooLargeError extends Error {}

/**
 * Read the request body as text, but never buffer more than `limit` bytes.
 * A declared Content-Length over the limit is rejected before any byte is
 * read. Otherwise the body stream is metered chunk by chunk and the read is
 * cut off (and the stream cancelled) the moment the running total passes the
 * limit, so a chunked body with no Content-Length cannot grow without bound.
 * The bytes go into Hono's body cache, so later `c.req.json()` and the like
 * still work, and a body an earlier middleware cached is read from there.
 */
async function readBodyWithinLimit(c: Context, limit: number): Promise<string> {
	if (Object.keys(c.req.bodyCache).length > 0) {
		const cached = await c.req.arrayBuffer();
		if (cached.byteLength > limit) throw new PayloadTooLargeError();
		return strictDecoder.decode(cached);
	}

	const declared = Number(c.req.header("content-length"));
	if (declared > limit) throw new PayloadTooLargeError();

	// Copy chunks into one buffer that doubles as it fills: holding each chunk
	// would cost ~200 bytes of overhead per 1-byte chunk.
	let buffer = new Uint8Array(0);
	let total = 0;
	const body = c.req.raw.body;
	if (body) {
		const reader = body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			const end = total + value.byteLength;
			if (end > limit) {
				// Not awaited: a stream whose cancel never settles must not hang the request.
				reader.cancel().catch(() => {});
				throw new PayloadTooLargeError();
			}
			if (end > buffer.byteLength) {
				const grown = new Uint8Array(Math.min(limit, Math.max(end, buffer.byteLength * 2)));
				grown.set(buffer.subarray(0, total));
				buffer = grown;
			}
			buffer.set(value, total);
			total = end;
		}
	}

	const bytes = buffer.slice(0, total).buffer;
	// Hono types bodyCache as Partial<Body> but stores the promises the Body methods return.
	(c.req.bodyCache as Record<string, Promise<ArrayBuffer>>).arrayBuffer = Promise.resolve(bytes);
	return strictDecoder.decode(bytes);
}

export function webhookVerify(options: WebhookVerifyOptions) {
	const { provider, onError } = options;
	const maxRequestBodySize = options.maxRequestBodySize ?? DEFAULT_MAX_REQUEST_BODY_SIZE;
	if (typeof maxRequestBodySize !== "number" || !(maxRequestBodySize >= 0)) {
		throw new Error(
			"webhookVerify: maxRequestBodySize must be a non-negative number or Infinity",
		);
	}

	return createMiddleware<{ Variables: WebhookVerifyVariables }>(async (c, next) => {
		let rawBody: string;
		try {
			rawBody = await readBodyWithinLimit(c, maxRequestBodySize);
		} catch (err) {
			const error =
				err instanceof PayloadTooLargeError
					? payloadTooLarge(`Request body exceeds the ${maxRequestBodySize}-byte limit`)
					: bodyReadFailed("Could not read the request body");
			if (onError) return onError(error, c);
			return await errorResponse(error);
		}

		const result = await provider.verify({
			rawBody,
			headers: c.req.raw.headers,
			url: c.req.url,
		});

		if (!result.valid) {
			const reason: VerifyFailureReason = result.reason ?? "invalid-signature";
			const detailMessages: Record<VerifyFailureReason, string> = {
				"missing-signature": "Required webhook signature header is missing",
				"invalid-signature": "Signature verification failed",
				"timestamp-expired": "Webhook timestamp is outside the allowed tolerance",
			};
			const errorFns: Record<VerifyFailureReason, typeof invalidSignature> = {
				"missing-signature": missingSignature,
				"invalid-signature": invalidSignature,
				"timestamp-expired": timestampExpired,
			};
			// Fallback handles custom providers that may return non-standard reasons
			const errorFn = errorFns[reason] ?? invalidSignature;
			const error = errorFn(detailMessages[reason] ?? "Signature verification failed");
			if (onError) return onError(error, c);
			return await errorResponse(error);
		}

		c.set("webhookRawBody", rawBody);
		c.set("webhookProvider", provider.name);
		let payload: unknown;
		try {
			payload = JSON.parse(rawBody);
		} catch {
			payload = null;
		}
		c.set("webhookPayload", payload);
		const id = provider.getId?.({ headers: c.req.raw.headers, payload });
		if (id) c.set("webhookId", id);

		await next();
	});
}
