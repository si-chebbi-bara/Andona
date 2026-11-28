export async function chat(messages) {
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

  // Cap the reply length (and cost). Thinking models count thinking tokens here too.
  const body = { contents, generationConfig: { maxOutputTokens: 1024 } };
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
    // Give up after 20 s so a slow Gemini triggers the Ollama fallback
    signal: AbortSignal.timeout(20000),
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

  // A 200 can still carry no text (safety block, or all tokens spent on thinking).
  // Throw so llm/index.js falls back to Ollama instead of sending an empty reply.
  if (!text.trim()) {
    const finishReason = candidate?.finishReason ?? "none";
    const blockReason = data.promptFeedback?.blockReason ?? "none";
    throw new Error(`Gemini returned an empty reply (finishReason: ${finishReason}, blockReason: ${blockReason})`);
  }
  return text;
}