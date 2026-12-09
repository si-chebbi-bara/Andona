// Language Coach: turns a scenario into the system prompt the AI follows.
import { prisma } from "./db.js";

// Used only if the AppConfig row is missing (the seed normally creates it)
const DEFAULT_COACH_PROMPT = `You are Andona, a friendly language coach. You play a role in a short scenario.
Stay in your role, speak only the practice language, and keep each reply to 1 to 3 sentences.
Adapt your words to the learner's level.`;

const LANGUAGE_NAMES = { EN: "English", FR: "French" };

// Middleware for POST /chat, AFTER validateChatBody and BEFORE reserveDailyUnit:
// a wrong scenarioId is refused without spending the user's quota.
// Sets req.scenario when the body has a scenarioId.
export async function loadScenario(req, res, next) {
  const { scenarioId } = req.body;
  if (scenarioId === undefined) return next(); // a normal chat, not a role-play

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id: scenarioId } });
    // A hidden scenario counts as missing: learners can't play it any more
    if (!scenario || !scenario.isActive) {
      return res.status(404).json({ error: "Scenario not found." });
    }
    req.scenario = scenario;
    next();
  } catch (err) {
    next(err); // database error -> errorHandler (500)
  }
}

// The system prompt = the admin's coach prompt (AppConfig) + this scenario.
// Only the server writes it: the app can't send "system" messages (validateChatBody).
export async function buildCoachPrompt(scenario) {
  const config = await prisma.appConfig.findUnique({ where: { id: 1 } });
  const language = LANGUAGE_NAMES[scenario.language];

  return `${config?.coachPrompt ?? DEFAULT_COACH_PROMPT}

Scenario: ${scenario.title}
Your role: ${scenario.aiRole}
The learner's goal: ${scenario.goal}
Practice language: ${language}. Learner level: ${scenario.level} (CEFR).
You already opened the conversation with: "${scenario.openingLine}"

Rules:
- Always answer in ${language}, even if the learner writes in another language.
- Stay in your role and help the learner reach the goal.
- If the learner's last message has a mistake (grammar, vocabulary, spelling), end your reply with ONE extra line in exactly this format:
✏️ <what the learner wrote> → <the corrected version> (<a very short reason>)
- If there is no mistake, do not add that line.`;
}
