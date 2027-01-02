import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useEffect, useState, type ReactNode } from "react";

export function Shell({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [theme, setTheme] = useState(() => localStorage.getItem("chess.theme") ?? "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("chess.theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f6f1e7" : "#14110d");
  }, [theme]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="brand-mark">
          Chess
        </Link>
        <nav className="nav" aria-label="Primary">
          <NavLink to="/play">Play</NavLink>
          <NavLink to="/computer">Computer</NavLink>
          <NavLink to="/puzzles">Puzzles</NavLink>
          <NavLink to="/leaderboard">Leaders</NavLink>
          <NavLink to="/tournaments">Arena</NavLink>
          {auth.user && <NavLink to="/friends">Friends</NavLink>}
          {auth.user?.isAdmin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="top-actions">
          <button type="button" className="ghost" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          {auth.user ? (
            <>
              <Link to={`/u/${auth.user.username}`}>{auth.user.username}</Link>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  void auth.logout().then(() => window.dispatchEvent(new Event("chess-auth")))
                }
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/signup" className="primary small">
                Sign up
              </Link>
            </>
          )}
        </div>
      </header>
      {children}
      <footer className="footer">
        <span>Live chess for anyone with a browser.</span>
        <a href="https://github.com/PrashantMaurya007/Chess">GitHub</a>
      </footer>
    </div>
  );
}
