// Startup safety check: refuse to run with a weak login-token secret.
// Anyone who knows or guesses JWT_SECRET can forge tokens for any user (even admins).
const WEAK = new Set(["change_me", "changeme", "secret", "password", "jwt_secret", "your_secret_here"]);

export function assertEnv() {
  const s = process.env.JWT_SECRET ?? "";
  if (s.length < 32 || WEAK.has(s.toLowerCase())) {
    console.error("FATAL: JWT_SECRET must be set, at least 32 characters, and not a placeholder.");
    process.exit(1);
  }
}
