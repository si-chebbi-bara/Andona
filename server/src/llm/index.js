import * as gemini from "./gemini.js";
import * as ollama from "./ollama.js";

const providers = { gemini, ollama };

// The request was cut by our AbortSignal.timeout: the provider may still have billed it.
export const isTimeout = (e) => e?.name === "TimeoutError" || e?.name === "AbortError";
// Provider-side trouble the user can't cause: rate limited, server error, or no connection.
// (Node's fetch throws TypeError "fetch failed" for ECONNREFUSED, DNS errors, ...)
export const isOutage = (e) => e?.status === 429 || e?.status >= 500 || (e instanceof TypeError && e.message === "fetch failed");

// system (optional): instructions written by the server (e.g. the coach prompt).
// It is added as a first { role: "system" } message: gemini.js turns it into Gemini's
// systemInstruction, and Ollama understands "system" messages natively.
export async function chat(messages, preferred, system) {
  const first = preferred || process.env.DEFAULT_PROVIDER || "gemini";
  const fullMessages = system ? [{ role: "system", content: system }, ...messages] : messages;

  // hasOwn, not providers[first]: "constructor" or "toString" must not count as providers
  if (!Object.hasOwn(providers, first)) {
    throw new Error(`Unknown provider: ${first}`);
  }

  const order = [first, ...Object.keys(providers).filter((name) => name !== first)];

  const errors = [];
  for (const name of order) {
    try {
      const reply = await providers[name].chat(fullMessages);
      return { reply, provider: name };
    } catch (err) {
      console.error(`Provider ${name} failed:`, err.message);
      errors.push(err);
    }
  }

  // Refund the user's unit ONLY if every provider failed from an outage.
  // Not refundable: timeouts, empty replies / safety blocks, 4xx, anything unknown
  // (a user can trigger blocks and 4xx on purpose, and they may be billed).
  const lastError = errors.at(-1);
  lastError.refundable = errors.every((e) => !isTimeout(e) && isOutage(e));
  throw lastError;
}
