// TEST ONLY. Preloaded by scripts/security-test.mjs and scripts/lessons-test.mjs with:
//   node --import ./scripts/stub-fetch.mjs src/index.js
// Fakes Google's Gemini API so tests can trigger failures without real calls.
// STUB_GEMINI = 503 | 400 | empty | lessons. Every other host goes through the real fetch.
const mode = process.env.STUB_GEMINI;

const FAKE = {
  503: { status: 503, body: { error: { code: 503, message: "stub: model overloaded", status: "UNAVAILABLE" } } },
  400: { status: 400, body: { error: { code: 400, message: "stub: invalid argument", status: "INVALID_ARGUMENT" } } },
  empty: { status: 200, body: { candidates: [{ content: { parts: [{ text: "" }] }, finishReason: "SAFETY" }] } },
};

// "lessons": replies like a well-behaved model, for the Learn tests (src/learn.js prompts).
// - answer judge: accepts an answer only if it contains "STUB-OK"
// - lesson writer: a valid lesson with `count` exercises (inside ```json fences, like real
//   models often do), or plain text without JSON when the topic contains "STUB-INVALID"
function lessonsReply(requestBody) {
  const system = requestBody.systemInstruction?.parts?.[0]?.text ?? "";
  let input = {};
  try {
    input = JSON.parse(requestBody.contents?.[0]?.parts?.[0]?.text ?? "{}");
  } catch {
    // not one of our JSON prompts
  }

  if (system.includes("answer judge")) {
    const correct = String(input.learnerAnswer).includes("STUB-OK");
    return JSON.stringify({ correct, feedback: correct ? "stub: accepted" : "stub: rejected" });
  }

  if (system.includes("lesson writer")) {
    if (String(input.topic).includes("STUB-INVALID")) return "Sorry, I can't write JSON today.";
    const types = ["MULTIPLE_CHOICE", "TRANSLATE", "LISTEN_TYPE", "SPEAK"];
    const exercises = Array.from({ length: input.count }, (_, i) => {
      const type = types[i % types.length];
      const n = i + 1;
      if (type === "MULTIPLE_CHOICE") return { type, prompt: `Stub question ${n}?`, choices: ["Yes", "No", "Maybe"], answer: "Yes" };
      if (type === "TRANSLATE") return { type, prompt: `Phrase ${n}`, answer: `Sentence ${n}`, acceptedAnswers: [`The sentence ${n}`], hint: "stub hint" };
      return { type, prompt: `Stub sentence ${n}.`, answer: `Stub sentence ${n}.` };
    });
    const lesson = { title: `Stub: ${input.topic}`, description: "A lesson written by the test stub.", exercises };
    return "```json\n" + JSON.stringify(lesson) + "\n```";
  }

  return "stub reply";
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

if (mode) {
  if (mode !== "lessons" && !FAKE[mode]) throw new Error(`stub-fetch: unknown STUB_GEMINI "${mode}"`);
  const realFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "generativelanguage.googleapis.com") return realFetch(input, init);
    if (mode === "lessons") {
      const text = lessonsReply(JSON.parse(init.body));
      return json(200, { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] });
    }
    const { status, body } = FAKE[mode];
    return json(status, body);
  };
  console.log(`[stub-fetch] Gemini is stubbed: ${mode}`);
}
