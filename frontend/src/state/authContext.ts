import { createContext } from "react";
import type { AuthUser } from "../lib/api";

export type AuthValue = {
  user: AuthUser | null;
  google: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthValue | null>(null);
