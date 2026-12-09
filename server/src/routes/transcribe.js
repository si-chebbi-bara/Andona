// POST /transcribe  { audio: "<base64>", mimeType: "audio/aac" }  ->  { text }
// The app records the learner's voice, sends it here, and puts the text in the input box.
// Mounted in index.js behind requireAuth + chatBurstLimiter + a 7 MB JSON parser.
// Costs 1 unit of the daily AI quota, so a voice turn (transcribe + answer) costs 2.
// Only Gemini can transcribe: there is no Ollama fallback (the app then lets the user type).
import { Router } from "express";
import * as gemini from "../llm/gemini.js";
import { isOutage, isTimeout } from "../llm/index.js";
import { refundUnit, reserveDailyUnit } from "../usage.js";

const router = Router();

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB of audio (about 10 minutes at the app's settings)
// Compressed silence is tiny (2 s = under 0.5 KB) while speech is ~8 KB per second.
// Gemini sometimes invents words for silence, so very small recordings are refused for free.
const MIN_AUDIO_BYTES = 2000;
// Formats Gemini accepts. The app sends audio/aac (Android) or audio/mp4 (iOS .m4a).
const AUDIO_TYPES = new Set(["audio/aac", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac"]);
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function fail(res, status, error) {
  return res.status(status).json({ error });
}

// Checks the body BEFORE the quota is touched, like validateChatBody does for /chat.
function validateAudio(req, res, next) {
  const body = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(res, 400, "Expected a JSON object body.");
  }
  const { audio, mimeType } = body;
  if (typeof mimeType !== "string" || !AUDIO_TYPES.has(mimeType)) {
    return fail(res, 400, `mimeType must be one of: ${[...AUDIO_TYPES].join(", ")}.`);
  }
  if (typeof audio !== "string" || audio.length === 0 || audio.length % 4 !== 0 || !BASE64_PATTERN.test(audio)) {
    return fail(res, 400, "audio must be a base64 string.");
  }
  // Size of the decoded audio, computed without decoding it
  const bytes = Buffer.byteLength(audio, "base64");
  if (bytes > MAX_AUDIO_BYTES) {
    return fail(res, 413, "The recording is too long (max 5 MB).");
  }
  if (bytes < MIN_AUDIO_BYTES) {
    return fail(res, 400, "The recording is too short or silent. Hold the mic a bit longer.");
  }
  req.body = { audio, mimeType }; // rebuild: any extra field is dropped
  next();
}

router.post("/", validateAudio, reserveDailyUnit, async (req, res) => {
  try {
    const text = await gemini.transcribe(req.body.audio, req.body.mimeType);
    if (!text) {
      // Silence or noise: Gemini did the work, so the unit stays used
      return fail(res, 422, "No speech was heard. Try again closer to the microphone.");
    }
    res.json({ text });
  } catch (error) {
    console.error("Transcription failed:", error.message);
    // Same refund rule as /chat: only an outage (429, 5xx, no connection) without a timeout
    if (!isTimeout(error) && isOutage(error)) {
      await refundUnit(req.user.id, req.usageDay).catch((e) => console.error("Refund failed:", e.message));
    }
    fail(res, 500, "Transcription failed. Please type your message.");
  }
});

export default router;
