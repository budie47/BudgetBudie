/** Collects submitted text fields to send back with validation errors, leaving out passwords. */
export function echoValues(formData: FormData, omit: string[] = []): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string" || key.startsWith("$") || omit.includes(key)) continue;
    values[key] = value;
  }
  return values;
}
