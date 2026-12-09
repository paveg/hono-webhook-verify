import { defineConfig } from "tsup";

export default defineConfig({
	entry: {
		index: "src/index.ts",
		"providers/stripe": "src/providers/stripe.ts",
		"providers/github": "src/providers/github.ts",
		"providers/slack": "src/providers/slack.ts",
		"providers/shopify": "src/providers/shopify.ts",
		"providers/twilio": "src/providers/twilio.ts",
		"providers/line": "src/providers/line.ts",
		"providers/discord": "src/providers/discord.ts",
		"providers/standard-webhooks": "src/providers/standard-webhooks.ts",
	},
	format: ["esm", "cjs"],
	dts: true,
	clean: true,
	sourcemap: false,
	external: ["hono", "hono-problem-details"],
});
