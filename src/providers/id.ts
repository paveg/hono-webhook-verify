/** Reads a non-empty string field from a parsed JSON payload */
export function stringField(payload: unknown, field: string): string | undefined {
	if (typeof payload !== "object" || payload === null) return undefined;
	const value = (payload as Record<string, unknown>)[field];
	return typeof value === "string" && value !== "" ? value : undefined;
}
