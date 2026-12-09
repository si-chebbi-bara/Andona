// All calls from the app to the Andona server go through this file.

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

// ─────────────── Login token ───────────────

// The token of the logged-in user, kept in memory for every request.
// AuthContext saves it in secure storage and puts it here at startup.
let authToken: string | null = null;

// Called when the server says the session is no longer valid.
// AuthContext plugs "log out" into it.
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorized = handler;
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
    throw new Error("EXPO_PUBLIC_API_URL is not set. Create app/.env from .env.example.");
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
    throw new Error(`Can't reach the server at ${API_URL}. Check Wi-Fi and that the server is running.`);
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message: string = data.error ?? `Server error ${res.status}`;

    // We sent a token and the server refused it (expired, deleted account, banned):
    // the session is over, so log out. A wrong password on the Login screen also
    // gives 401, but then no token was sent, so we don't log out.
    const sessionOver = res.status === 401 || (res.status === 403 && message.includes("banned"));
    if (authToken && sessionOver) onUnauthorized?.();

    throw new Error(message);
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
export function sendChat(messages: ChatMessage[]) {
  return request<ChatResult>("/chat", {
    method: "POST",
    body: { messages: messages.slice(-MAX_CHAT_MESSAGES) },
  });
}