// Ollama provider: sends the conversation to the local Ollama server
// and returns the model's reply as plain text.
export async function chat(messages) {
  const res = await fetch(`${process.env.OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL,
      // Ollama uses the same { role, content } format as we do, including a first
      // "system" message (the coach prompt added by llm/index.js)
      messages,
      stream: false, // get the whole answer in one response
      options: { num_predict: 512 }, // max tokens in the reply (must be inside "options")
    }),
    // Give up after 30 s instead of hanging the request forever
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const err = new Error(`Ollama error ${res.status}`);
    err.status = res.status; // llm/index.js uses it to decide on a refund
    throw err;
  }

  const data = await res.json();
  return data.message?.content ?? "";
}
