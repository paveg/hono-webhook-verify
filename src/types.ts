import type { Context } from "hono";

import type { WebhookProvider } from "./providers/types.js";

/** Middleware options */
export interface WebhookVerifyOptions {
	provider: WebhookProvider;
	onError?: (error: WebhookVerifyError, c: Context) => Response | Promise<Response>;
	/**
	 * Maximum request body size in bytes. A request whose body is larger is
	 * rejected with 413 before the whole body is buffered, so an oversized or
	 * endless body cannot exhaust memory. A declared `Content-Length` over the
	 * limit is refused up front; a chunked body with no `Content-Length` is
	 * counted as it streams in and cut off once the limit is passed.
	 * Defaults to 4 MiB. Pass `Infinity` to disable the check.
	 */
	maxRequestBodySize?: number;
}

/** Error object passed to onError callback */
export interface WebhookVerifyError {
	type: string;
	title: string;
	status: number;
	detail: string;
}

/** Context variables set by the middleware */
export interface WebhookVerifyVariables {
	webhookRawBody: string;
	webhookPayload: unknown;
	webhookProvider: string;
	/** Sender's delivery identifier for deduplicating retries, when the provider exposes one */
	webhookId?: string;
}
