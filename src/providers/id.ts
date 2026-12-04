/** Reads a non-empty string field from a parsed JSON payload */
export function stringField(payload: unknown, field: string): string | undefined {
	// Primitives index to undefined (or to a non-string, such as a string's length).
	const value = (payload as Record<string, unknown> | null | undefined)?.[field];
	return typeof value === "string" && value !== "" ? value : undefined;
}
