"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export interface AuthUser {
	id?: string;
	username?: string;
	email?: string;
	iat?: number;
	exp?: number;
}

interface AuthContextValue {
	isInitialized: boolean;
	isAuthenticated: boolean;
	token: string | null;
	user: AuthUser | null;
	login: (token: string) => void;
	logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function decodeBase64Url(base64url: string): string {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (base64.length % 4)) % 4;
  const padded = base64 + "=".repeat(padLength);
  if (typeof window !== "undefined") {
    try {
      return decodeURIComponent(
        Array.prototype.map
          .call(atob(padded), (c: string) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join("")
      );
    } catch {
      return atob(padded);
    }
  }
  return Buffer.from(padded, "base64").toString("utf8");
}

function parseJwt(token: string): AuthUser | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payloadJson = decodeBase64Url(parts[1]);
    const payload = JSON.parse(payloadJson) as { sub?: string; username?: string; email?: string; iat?: number; exp?: number };
    return {
      id: payload.sub,
      username: payload.username,
      email: payload.email,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isInitialized, setIsInitialized] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const applyToken = useCallback((newToken: string | null) => {
    setToken(newToken);
    const details = newToken ? parseJwt(newToken) : null;
    setUser(details);
  }, []);

  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    applyToken(stored);
    setIsInitialized(true);
  }, [applyToken]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "token") {
        applyToken(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [applyToken]);

  const login = useCallback((newToken: string) => {
    localStorage.setItem("token", newToken);
    applyToken(newToken);
  }, [applyToken]);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    applyToken(null);
  }, [applyToken]);

  const value = useMemo<AuthContextValue>(() => ({
    isInitialized,
    isAuthenticated: Boolean(token && user),
    token,
    user,
    login,
    logout,
  }), [isInitialized, token, user, login, logout]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}


