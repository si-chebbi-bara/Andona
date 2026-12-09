// Checks and cleans the /chat body BEFORE we spend any quota or AI tokens.
// After this runs, req.body is exactly { messages: [{ role, content }], provider },
// plus scenarioId when the app is in a Language Coach role-play.

const MAX_MESSAGES = 30;
const MAX_CONTENT_LENGTH = 4000;
// "system" is not allowed: only the server may write system prompts.
const ALLOWED_ROLES = new Set(["user", "assistant"]);
// A Set, not an object lookup, so names like "constructor" are never "found".
const ALLOWED_PROVIDERS = new Set(["gemini", "ollama"]);

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(res, error) {
  return res.status(400).json({ error });
}

export function validateChatBody(req, res, next) {
  const body = req.body;
  if (!isPlainObject(body)) {
    return fail(res, "Expected a JSON object body.");
  }

  const { messages, provider, scenarioId } = body;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) {
    return fail(res, `messages must be an array of 1 to ${MAX_MESSAGES} items.`);
  }

  const clean = [];
  for (const [i, m] of messages.entries()) {
    if (!isPlainObject(m)) {
      return fail(res, `messages[${i}] must be an object.`);
    }
    if (typeof m.role !== "string" || !ALLOWED_ROLES.has(m.role)) {
      return fail(res, `messages[${i}].role must be "user" or "assistant".`);
    }
    if (typeof m.content !== "string") {
      return fail(res, `messages[${i}].content must be a string.`);
    }
    const content = m.content.trim();
    if (!content) {
      return fail(res, `messages[${i}].content must not be empty.`);
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      return fail(res, `messages[${i}].content is longer than ${MAX_CONTENT_LENGTH} characters.`);
    }
    clean.push({ role: m.role, content }); // rebuild: any extra field is dropped
  }

  if (clean.at(-1).role !== "user") {
    return fail(res, "The last message must come from the user.");
  }

  if (provider !== undefined && (typeof provider !== "string" || !ALLOWED_PROVIDERS.has(provider))) {
    return fail(res, 'provider must be "gemini" or "ollama".');
  }

  // Only the id is checked here; coach.js checks the scenario exists and is active.
  if (scenarioId !== undefined && !(Number.isInteger(scenarioId) && scenarioId > 0)) {
    return fail(res, "scenarioId must be a positive integer.");
  }

  req.body = {
    messages: clean,
    // In production the server decides the provider; the client's choice is ignored.
    provider: process.env.NODE_ENV === "production" ? undefined : provider,
  };
  if (scenarioId !== undefined) req.body.scenarioId = scenarioId;
  next();
}
