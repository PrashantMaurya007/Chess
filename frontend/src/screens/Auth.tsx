import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../hooks/useAuth";

export function AuthScreen({ mode }: { mode: "login" | "signup" }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="page narrow">
      <h1>{mode === "login" ? "Log in" : "Create an account"}</h1>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          const path = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
          void api(path, {
            method: "POST",
            body: JSON.stringify(mode === "login" ? { email, password } : { email, username, password }),
          })
            .then(() => auth.refresh())
            .then(() => {
              window.dispatchEvent(new Event("chess-auth"));
              navigate("/play");
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not continue"));
        }}
      >
        <label className="field">
          Email
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        {mode === "signup" && (
          <label className="field">
            Username
            <input value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={20} />
          </label>
        )}
        <label className="field">
          Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
        </label>
        {error && <p className="banner warn">{error}</p>}
        <button className="primary" type="submit">
          {mode === "login" ? "Log in" : "Sign up"}
        </button>
        {auth.google && (
          <a className="secondary" href="/api/auth/google">
            Continue with Google
          </a>
        )}
      </form>
      <p className="muted">
        {mode === "login" ? (
          <>
            New here? <Link to="/signup">Sign up</Link>
          </>
        ) : (
          <>
            Already have an account? <Link to="/login">Log in</Link>
          </>
        )}
      </p>
    </main>
  );
}
