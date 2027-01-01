import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type AuthUser } from "../lib/api";
import { AuthContext } from "./authContext";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [google, setGoogle] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const me = await api<{ user: AuthUser | null }>("/api/auth/me");
    setUser(me.user);
  }, []);

  useEffect(() => {
    void Promise.all([
      refresh().catch(() => setUser(null)),
      api<{ google: boolean }>("/api/auth/providers")
        .then((body) => setGoogle(body.google))
        .catch(() => setGoogle(false)),
    ]).finally(() => setLoading(false));
  }, [refresh]);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, google, loading, refresh, logout }), [user, google, loading, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
