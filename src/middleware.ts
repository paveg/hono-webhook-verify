import { createMiddleware } from "hono/factory";
import { getHonoProblemDetails } from "./compat.js";
import { bodyReadFailed, invalidSignature, missingSignature, timestampExpired } from "./errors.js";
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

export function webhookVerify(options: WebhookVerifyOptions) {
	const { provider, onError } = options;

	return createMiddleware<{ Variables: WebhookVerifyVariables }>(async (c, next) => {
		let rawBody: string;
		try {
			rawBody = await c.req.text();
		} catch {
			const error = bodyReadFailed("Could not read the request body");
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
		c.set("webhookId", id ? id : undefined);

		await next();
	});
}
