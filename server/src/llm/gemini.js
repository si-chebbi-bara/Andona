// Gemini provider: sends the conversation to Google and returns the reply as plain text.
// Also transcribes recorded speech (Ollama can't do that).

// How long we wait before giving up, so a slow Gemini triggers the Ollama fallback.
// Default 20 s. On the deployed demo (no Ollama) you can lower it with GEMINI_TIMEOUT_MS=12000.
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 20000;

// Sends one generateContent request to Google. Returns the reply text ("" if there is
// none) and why Gemini stopped. Throws with err.status on an HTTP error.
async function generate(body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const details = await res.text(); // Google explains the problem in the body
    const err = new Error(`Gemini error ${res.status}: ${details.slice(0, 300)}`);
    err.status = res.status; // llm/index.js uses it to decide on a refund
    throw err;
  }

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  return {
    text: parts.map((p) => p.text ?? "").join(""),
    finishReason: candidate?.finishReason ?? "none",
    blockReason: data.promptFeedback?.blockReason ?? "none",
  };
}

export async function chat(messages) {
  // Gemini has no "system" role in `contents`: system messages (the coach prompt
  // added by llm/index.js) go to the separate systemInstruction field instead.
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");

  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body = {
    contents,
    generationConfig: {
      // Hard ceiling for thinking tokens + answer tokens TOGETHER. It also caps the cost.
      maxOutputTokens: 2048,
      // Gemini 3.5 Flash thinks at "medium" by default, which used ~770 of the old
      // 1024 tokens before writing a single word of the answer.
      // "LOW" = short thinking, so most of the budget goes to the answer.
      thinkingConfig: { thinkingLevel: "LOW" },
    },
  };
  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  const { text, finishReason, blockReason } = await generate(body);

  // A 200 can still carry no text (safety block, or the token budget ran out).
  // Throw so llm/index.js falls back to Ollama instead of sending an empty reply.
  if (!text.trim()) {
    throw new Error(`Gemini returned an empty reply (finishReason: ${finishReason}, blockReason: ${blockReason})`);
  }
  return text;
}

// What Gemini answers when the recording has no speech (silence, noise)
export const NO_SPEECH = "NO_SPEECH";

// Speech to text: the recording goes inline (base64) next to a short instruction.
// Returns the transcript, or "" when nothing was said.
export async function transcribe(audioBase64, mimeType) {
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType, data: audioBase64 } },
          {
            text:
              "Transcribe exactly what is said in this recording, in its own language (English or French). " +
              "Reply with the transcript only: no quotes, no comments, no translation. " +
              "Never invent or guess words that are not clearly spoken. " +
              `If there is no clear speech (silence, noise, music), reply with exactly ${NO_SPEECH}.`,
          },
        ],
      },
    ],
    generationConfig: { maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: "LOW" } },
  };

  const { text } = await generate(body);
  const transcript = text.trim();
  return transcript === NO_SPEECH ? "" : transcript;
}
