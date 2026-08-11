import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as authApi from "../api/auth";
import { ApiError } from "../api/client";
import type { PublicUser } from "../types";

type AuthContextValue = {
  user: PublicUser | null;
  isAuthenticated: boolean;
  /**
   * True until the initial `/auth/me` probe settles. Route guards must wait for
   * this — on a fresh page load the session lives in a cookie the browser
   * hasn't been asked about yet, so treating "no user *yet*" as "logged out"
   * would bounce a signed-in user to /login on every refresh.
   */
  isLoading: boolean;
  login: (email: string, password: string) => Promise<PublicUser>;
  signup: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<PublicUser>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const qc = useQueryClient();

  // Nothing about the session is readable from JS, so ask the server once on
  // mount. A 401 simply means "no cookie / expired" — that's a logged-out
  // visitor, not an error worth surfacing.
  useEffect(() => {
    let cancelled = false;

    authApi
      .me()
      .then(({ user: current }) => {
        if (!cancelled) setUser(current);
      })
      .catch((err) => {
        if (!cancelled && !(err instanceof ApiError)) console.error(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      // The response carries a token for non-browser clients; the browser ignores
      // it and relies on the Set-Cookie that came with the same response.
      const { user: next } = await authApi.login(email, password);
      // Every cached query (campaigns, ads, the review queue…) was scoped to
      // whoever was logged in when it was fetched — react-query has no idea
      // the identity behind the cookie just changed. Without this, switching
      // accounts in the same tab (the demo role-picker does exactly this) can
      // render one user's cached, agency-scoped data under a different one
      // until each query happens to revalidate on its own.
      qc.clear();
      setUser(next);
      return next;
    },
    [qc]
  );

  const signup = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      const { user: next } = await authApi.signup(input);
      qc.clear();
      setUser(next);
      return next;
    },
    [qc]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (err) {
      // Clearing the cookie is the server's job, but a failed call shouldn't
      // trap the user in a logged-in-looking UI — drop local state regardless.
      if (!(err instanceof ApiError)) throw err;
    } finally {
      qc.clear();
      setUser(null);
    }
  }, [qc]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      signup,
      logout,
    }),
    [user, isLoading, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
