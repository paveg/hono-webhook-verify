// Globals that README and docs/guide.md examples use without declaring them.
// scripts/check-readme.mjs type-checks every example against src/ with these in scope.
declare const process: { env: Record<string, string> };
declare const Bun: { env: Record<string, string> };

declare module "cloudflare:workers" {
	export const env: {
		STRIPE_WEBHOOK_SECRET: string;
		GITHUB_WEBHOOK_SECRET: string;
		IDEMPOTENCY_DB: import("hono-idempotency/stores/cloudflare-d1").D1DatabaseLike;
	};
}

// hono-idempotency is not a dependency here; this mirrors the parts of its public types
// that the examples use.
declare module "hono-idempotency" {
	export function idempotency(options: {
		store: unknown;
		cacheKeyPrefix?: string;
		key?: (c: import("hono").Context) => string | undefined;
	}): import("hono").MiddlewareHandler<{ Variables: { idempotencyKey: string | undefined } }>;
}
declare module "hono-idempotency/stores/cloudflare-d1" {
	export interface D1DatabaseLike {
		prepare(sql: string): unknown;
	}
	export function d1Store(options: { database: D1DatabaseLike; ttl?: number }): unknown;
}
