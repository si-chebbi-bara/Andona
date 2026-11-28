// TEST ONLY. Preloaded by scripts/security-test.mjs with:
//   node --import ./scripts/stub-fetch.mjs src/index.js
// Fakes Google's Gemini API so tests can trigger failures without real calls.
// STUB_GEMINI = 503 | 400 | empty. Every other host goes through the real fetch.
const mode = process.env.STUB_GEMINI;

const FAKE = {
  503: { status: 503, body: { error: { code: 503, message: "stub: model overloaded", status: "UNAVAILABLE" } } },
  400: { status: 400, body: { error: { code: 400, message: "stub: invalid argument", status: "INVALID_ARGUMENT" } } },
  empty: { status: 200, body: { candidates: [{ content: { parts: [{ text: "" }] }, finishReason: "SAFETY" }] } },
};

if (mode) {
  if (!FAKE[mode]) throw new Error(`stub-fetch: unknown STUB_GEMINI "${mode}"`);
  const realFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "generativelanguage.googleapis.com") return realFetch(input, init);
    const { status, body } = FAKE[mode];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  console.log(`[stub-fetch] Gemini is stubbed: ${mode}`);
}
