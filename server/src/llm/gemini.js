// Gemini provider: sends the conversation to Google and returns the reply as plain text.

// How long we wait before giving up, so a slow Gemini triggers the Ollama fallback.
// Default 20 s. On the deployed demo (no Ollama) you can lower it with GEMINI_TIMEOUT_MS=12000.
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 20000;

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
  const text = parts.map((p) => p.text ?? "").join("");

  // A 200 can still carry no text (safety block, or the token budget ran out).
  // Throw so llm/index.js falls back to Ollama instead of sending an empty reply.
  if (!text.trim()) {
    const finishReason = candidate?.finishReason ?? "none";
    const blockReason = data.promptFeedback?.blockReason ?? "none";
    throw new Error(`Gemini returned an empty reply (finishReason: ${finishReason}, blockReason: ${blockReason})`);
  }
  return text;
}