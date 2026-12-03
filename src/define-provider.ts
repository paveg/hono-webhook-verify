import type {
	VerifyContext,
	VerifyResult,
	WebhookIdContext,
	WebhookProvider,
} from "./providers/types.js";

export interface DefineProviderInput {
	name: string;
	verify(ctx: VerifyContext): Promise<VerifyResult>;
	getId?(ctx: WebhookIdContext): string | undefined;
}

/** Helper to define a custom webhook provider */
export function defineProvider<T>(
	factory: (options: T) => DefineProviderInput,
): (options: T) => WebhookProvider {
	return (options: T) => {
		const { name, verify, getId } = factory(options);
		return getId ? { name, verify, getId } : { name, verify };
	};
}
