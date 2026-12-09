// All calls from the app to the Andona server go through this file.
import { t, TKey } from "./i18n";

// Set in app/.env (see .env.example). Expo copies EXPO_PUBLIC_ variables into the app.
export const API_URL = process.env.EXPO_PUBLIC_API_URL;

const TIMEOUT_MS = 60000; // the server may try Gemini (up to 20 s) and then Ollama
const MAX_CHAT_MESSAGES = 20; // the server accepts at most 30, keep a margin

// ─────────────── Types shared with the screens ───────────────

export type Role = "USER" | "ADMIN";

// What the server sends about a user (never the password hash)
export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
};

// Answer of /auth/login and /auth/register
export type AuthResult = {
  token: string;
  user: User;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResult = {
  reply: string;
  provider: string; // "gemini" or "ollama"
};

export type Language = "EN" | "FR";
export type Level = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

// A role-play situation of the Language Coach
export type Scenario = {
  id: number;
  title: string;
  language: Language;
  level: Level;
  aiRole: string; // who the AI plays
  goal: string; // what the learner must do
  openingLine: string; // the AI's first sentence
  isActive?: boolean; // only sent to admins
};

export type ScenarioInput = Omit<Scenario, "id">;

// Admin only
export type AccountStatus = "ACTIVE" | "BANNED";

export type AdminUser = User & {
  status: AccountStatus;
  createdAt: string; // ISO date
  lastLoginAt: string | null;
  aiRequestsToday?: number; // only in the list
};

export type AdminStats = {
  totalUsers: number;
  activeUsers: number;
  bannedUsers: number;
  aiRequestsToday: number;
  scenarios: number;
  officialCourses: number;
};

// ─────────────── Login token ───────────────

// The token of the logged-in user, kept in memory for every request.
// AuthContext saves it in secure storage and puts it here at startup.
let authToken: string | null = null;

// Called when the server says the session is no longer valid, with its message.
// AuthContext plugs "log out and show this message" into it.
let onUnauthorized: ((message: string) => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setOnUnauthorized(handler: ((message: string) => void) | null) {
  onUnauthorized = handler;
}

// ─────────────── Server errors in the app's language ───────────────

// The server writes its errors in English. The ones a user meets in normal use are
// translated here (matched by how they start); any other message is shown as it is.
const SERVER_ERRORS: [string, TKey][] = [
  ["Invalid email or password", "serverErrors.badLogin"],
  ["This account has been banned", "serverErrors.banned"],
  ["This email is already registered", "serverErrors.emailTaken"],
  ["Invalid or expired session", "serverErrors.sessionExpired"],
  ["Too many attempts", "serverErrors.tooMany"],
  ["Daily AI limit reached", "serverErrors.dailyLimit"],
  ["The AI service is at capacity", "serverErrors.capacity"],
  ["AI request failed", "serverErrors.aiFailed"],
  ["No speech was heard", "serverErrors.noSpeech"],
  ["The recording is too short", "serverErrors.tooShort"],
  ["Transcription failed", "serverErrors.transcribeFailed"],
];

function translateServerError(message: string) {
  const known = SERVER_ERRORS.find(([start]) => message.startsWith(start));
  // {n} = the first number of the message, e.g. the daily limit
  return known ? t(known[1], { n: message.match(/\d+/)?.[0] ?? "" }) : message;
}

// ─────────────── One helper for every request ───────────────

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
};

// Sends a request to the server and returns the JSON answer.
// Throws an Error with a message the screens can show as is.
async function request<T>(path: string, { method = "GET", body }: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new Error(t("errors.noApiUrl"));
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  // Cancel the request if the server takes too long
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    // fetch only throws when there is no answer at all (wrong IP, server off, timeout)
    throw new Error(t("errors.network", { url: API_URL }));
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message: string = data.error ?? t("errors.server", { status: res.status });

    // We sent a token and the server refused it (expired, deleted account, banned):
    // the session is over, so log out. A wrong password on the Login screen also
    // gives 401, but then no token was sent, so we don't log out.
    const sessionOver = res.status === 401 || (res.status === 403 && message.includes("banned"));
    const shown = translateServerError(message);
    if (authToken && sessionOver) onUnauthorized?.(shown);

    throw new Error(shown);
  }

  return data as T;
}

// ─────────────── Auth ───────────────

export function login(email: string, password: string) {
  return request<AuthResult>("/auth/login", { method: "POST", body: { email, password } });
}

export function register(name: string, email: string, password: string) {
  return request<AuthResult>("/auth/register", { method: "POST", body: { name, email, password } });
}

// Who is logged in with the current token (role read fresh from the database)
export async function getMe(): Promise<User> {
  const data = await request<{ user: User }>("/auth/me");
  return data.user;
}

// ─────────────── Chat ───────────────

// Sends the end of the conversation to POST /chat and returns the AI's answer.
// With a scenarioId the server answers as the Language Coach of that role-play.
export function sendChat(messages: ChatMessage[], scenarioId?: number) {
  return request<ChatResult>("/chat", {
    method: "POST",
    body: { messages: messages.slice(-MAX_CHAT_MESSAGES), scenarioId },
  });
}

// Sends a voice recording (base64) to POST /transcribe and returns the text heard.
export async function transcribe(audio: string, mimeType: string): Promise<string> {
  const data = await request<{ text: string }>("/transcribe", { method: "POST", body: { audio, mimeType } });
  return data.text;
}

// ─────────────── Language Coach ───────────────

// The active role-play scenarios
export async function getScenarios(): Promise<Scenario[]> {
  const data = await request<{ scenarios: Scenario[] }>("/scenarios");
  return data.scenarios;
}
// ─────────────── Admin (the server refuses these for non-admins) ───────────────

export function getAdminStats() {
  return request<AdminStats>("/admin/stats");
}

export async function getAdminUsers(search = ""): Promise<AdminUser[]> {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  const data = await request<{ users: AdminUser[] }>(`/admin/users${query}`);
  return data.users;
}

// Ban / unban ({ status }) or change the role ({ role }) of a user
export async function updateAdminUser(id: number, change: { status?: AccountStatus; role?: Role }) {
  const data = await request<{ user: AdminUser }>(`/admin/users/${id}`, { method: "PATCH", body: change });
  return data.user;
}

export async function getAdminScenarios(): Promise<Scenario[]> {
  const data = await request<{ scenarios: Scenario[] }>("/admin/scenarios");
  return data.scenarios;
}

export async function createScenario(input: ScenarioInput) {
  const data = await request<{ scenario: Scenario }>("/admin/scenarios", { method: "POST", body: input });
  return data.scenario;
}

export async function updateScenario(id: number, change: Partial<ScenarioInput>) {
  const data = await request<{ scenario: Scenario }>(`/admin/scenarios/${id}`, { method: "PATCH", body: change });
  return data.scenario;
}
