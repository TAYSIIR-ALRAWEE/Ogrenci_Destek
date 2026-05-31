import { createContext, useContext, useState, useEffect, useCallback } from "react";
import axios from "axios";

const AuthContext = createContext(null);

const BASE_URL = "http://localhost:8000";

export function AuthProvider({ children }) {
  const [user, setUser]   = useState(null);   // { name, email, role }
  const [token, setToken] = useState(null);
  const [ready, setReady] = useState(false);  // true once we've checked localStorage

  // ---------------------------------------------------------------------------
  // Hydrate from localStorage on first mount
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const saved = localStorage.getItem("hd_token");
    const savedUser = localStorage.getItem("hd_user");
    if (saved && savedUser) {
      try {
        // Basic expiry check — decode payload without verifying signature
        const payload = JSON.parse(atob(saved.split(".")[1]));
        if (payload.exp * 1000 > Date.now()) {
          setToken(saved);
          setUser(JSON.parse(savedUser));
        } else {
          // Expired — clear storage
          localStorage.removeItem("hd_token");
          localStorage.removeItem("hd_user");
        }
      } catch {
        localStorage.removeItem("hd_token");
        localStorage.removeItem("hd_user");
      }
    }
    setReady(true);
  }, []);

  // ---------------------------------------------------------------------------
  // Axios interceptor — attach Bearer token to every request automatically
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const interceptorId = axios.interceptors.request.use((config) => {
      const t = localStorage.getItem("hd_token");
      if (t) {
        config.headers = config.headers || {};
        config.headers["Authorization"] = `Bearer ${t}`;
      }
      return config;
    });
    return () => axios.interceptors.request.eject(interceptorId);
  }, []);

  // ---------------------------------------------------------------------------
  // Auth actions
  // ---------------------------------------------------------------------------
  const login = useCallback((newToken, userData) => {
    localStorage.setItem("hd_token", newToken);
    localStorage.setItem("hd_user", JSON.stringify(userData));
    setToken(newToken);
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("hd_token");
    localStorage.removeItem("hd_user");
    setToken(null);
    setUser(null);
  }, []);

  const updateUser = useCallback((updatedFields) => {
    setUser(prev => {
      if (!prev) return prev;
      const updated = { ...prev, ...updatedFields };
      localStorage.setItem("hd_user", JSON.stringify(updated));
      return updated;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // apiFetch replacement that uses Bearer token (for components that use fetch)
  // ---------------------------------------------------------------------------
  const authHeaders = useCallback(() => {
    const t = localStorage.getItem("hd_token");
    return t ? { "Authorization": `Bearer ${t}` } : {};
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, login, logout, ready, authHeaders, BASE_URL, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
