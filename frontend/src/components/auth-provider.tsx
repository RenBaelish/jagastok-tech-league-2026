"use client";

import * as React from "react";
import {
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  loginDemoManager,
  loginWithEmail,
  persistAuthSession,
  registerAccount,
} from "@/lib/api";
import { UserInfo } from "@/lib/types";

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  isHydrated: boolean;
  isLoggingIn: boolean;
  signInDemo: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserInfo | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const [isHydrated, setIsHydrated] = React.useState(false);
  const [isLoggingIn, setIsLoggingIn] = React.useState(false);

  React.useEffect(() => {
    setToken(getStoredToken());
    setUser(getStoredUser());
    setIsHydrated(true);
  }, []);

  const signInDemo = React.useCallback(async () => {
    setIsLoggingIn(true);
    try {
      const session = await loginDemoManager();
      persistAuthSession(session);
      setToken(session.access_token);
      setUser(session.user);
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const signIn = React.useCallback(async (email: string, password: string) => {
    setIsLoggingIn(true);
    try {
      const session = await loginWithEmail(email, password);
      persistAuthSession(session);
      setToken(session.access_token);
      setUser(session.user);
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const register = React.useCallback(async (name: string, email: string, password: string) => {
    setIsLoggingIn(true);
    try {
      const session = await registerAccount(name, email, password);
      persistAuthSession(session);
      setToken(session.access_token);
      setUser(session.user);
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const signOut = React.useCallback(() => {
    clearAuthSession();
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, isHydrated, isLoggingIn, signInDemo, signIn, register, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  }
  return ctx;
}
