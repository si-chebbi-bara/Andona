// Small checks shared by the routes that validate request bodies and ids.

// Sets, not object lookups, so names like "constructor" are never "found"
export const LANGUAGES = new Set(["EN", "FR"]);
export const LEVELS = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);

// true for { ... }, false for null, arrays, strings, numbers
export function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// "12" -> 12. Anything else ("abc", "1.5", "-3") -> null
export function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// A trimmed, non-empty text of at most maxLength characters, or null
export function cleanText(value, maxLength) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}
