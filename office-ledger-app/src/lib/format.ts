export function normalizeEmployeeId(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, "").trim().toUpperCase();
}

export function normalizeText(value: unknown) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ");
}

export function toTitleCase(value: unknown) {
  return normalizeText(value)
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function parseOptionalDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = new Date(`${value.trim()}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function safeErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message && !error.message.includes("Mongo")) {
    return error.message;
  }
  return fallback;
}
