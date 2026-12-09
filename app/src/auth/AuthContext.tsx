import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import * as api from "../api";
import type { AuthResult, User } from "../api";

// The key under which the token is saved in the phone's secure storage
const TOKEN_KEY = "andona_token";

// What every screen can read with useAuth()
type AuthState = {
  user: User | null; // null = nobody logged in
  loading: boolean; // true while we check the saved token at startup
  notice: string | null; // why the session ended (banned, expired), shown on the Login screen
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearNotice: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

// Wraps the whole app (see App.tsx) and holds the logged-in user.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Forget the session everywhere: memory, api.ts and secure storage.
  // Setting user to null makes the navigator show the Login screen.
  const logout = useCallback(async () => {
    api.setAuthToken(null);
    setUser(null);
    // If the phone storage fails, the user is still logged out in memory (and the
    // server refuses an old token once it expires), so the error is ignored.
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  }, []);

  // Runs once when the app opens.
  useEffect(() => {
    // If the server refuses our token later (expired, banned), log out
    // and keep the server's message so the Login screen can explain why.
    api.setOnUnauthorized((message) => {
      setNotice(message);
      logout();
    });

    // Restore the session saved on a previous launch.
    async function restoreSession() {
      try {
        const token = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!token) return; // never logged in, or logged out

        api.setAuthToken(token);
        // Ask the server who this token belongs to: the role comes from the
        // database, so a ban or a role change made by an admin applies here.
        setUser(await api.getMe());
      } catch {
        // Invalid token: onUnauthorized already logged out.
        // Server unreachable: stay on the Login screen, the token stays saved
        // so the next launch can try again.
        api.setAuthToken(null);
      } finally {
        setLoading(false);
      }
    }

    restoreSession();

    return () => api.setOnUnauthorized(null);
  }, [logout]);

  // Save a new session after login or register.
  async function saveSession({ token, user }: AuthResult) {
    setNotice(null);
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    api.setAuthToken(token);
    setUser(user);
  }

  // Errors (wrong password, email taken...) are thrown to the screen, which shows them.
  const login = useCallback(async (email: string, password: string) => {
    await saveSession(await api.login(email, password));
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    await saveSession(await api.register(name, email, password));
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  // useMemo: screens only re-render when one of these values really changes
  const value = useMemo(
    () => ({ user, loading, notice, login, register, logout, clearNotice }),
    [user, loading, notice, login, register, logout, clearNotice]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// The hook screens use:  const { user, logout } = useAuth();
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider> (see App.tsx).");
  }
  return context;
}