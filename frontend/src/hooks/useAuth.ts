import { useContext } from "react";
import { AuthContext, type AuthValue } from "../state/authContext";

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth requires AuthProvider");
  return value;
}
