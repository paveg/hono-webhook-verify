/** Known verification failure reasons */
export type VerifyFailureReason = "missing-signature" | "invalid-signature" | "timestamp-expired";

/** Provider verification result */
export interface VerifyResult {
	valid: boolean;
	reason?: VerifyFailureReason;
}

/** Context passed to provider's verify method */
export interface VerifyContext {
	rawBody: string;
	headers: Headers;
	/** Required for Twilio (URL is part of the signature payload) */
	url?: string;
}

/** Context passed to provider's getId method (after verification succeeds) */
export interface WebhookIdContext {
	headers: Headers;
	/** Parsed JSON body, or null when the body is not JSON */
	payload: unknown;
}

/** Webhook provider definition */
export interface WebhookProvider {
	name: string;
	verify(ctx: VerifyContext): Promise<VerifyResult>;
	/**
	 * Returns the sender's identifier for this delivery, used to deduplicate retries.
	 * Return undefined when the request carries no stable identifier.
	 */
	getId?(ctx: WebhookIdContext): string | undefined;
}

/** Factory function type for creating providers with options */
export type ProviderFactory<T> = (options: T) => WebhookProvider;
