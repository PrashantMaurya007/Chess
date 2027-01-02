import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Admin } from "./screens/Admin";
import { AuthScreen } from "./screens/Auth";
import { Computer } from "./screens/Computer";
import { Friends } from "./screens/Friends";
import { GameScreen } from "./screens/Game";
import { Home } from "./screens/Home";
import { Landing } from "./screens/Landing";
import { Leaderboard } from "./screens/Leaderboard";
import { Profile } from "./screens/Profile";
import { Puzzles } from "./screens/Puzzles";
import { Replay } from "./screens/Replay";
import { Tournaments } from "./screens/Tournaments";
import { AuthProvider } from "./state/AuthContext";
import { ChessProvider } from "./state/ChessContext";
import "./index.css";

export default function App() {
  return (
    <AuthProvider>
      <ChessProvider>
        <BrowserRouter>
          <Shell>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/play" element={<Landing />} />
              <Route path="/invite/:code" element={<Landing />} />
              <Route path="/login" element={<AuthScreen mode="login" />} />
              <Route path="/signup" element={<AuthScreen mode="signup" />} />
              <Route path="/u/:username" element={<Profile />} />
              <Route path="/leaderboard" element={<Leaderboard />} />
              <Route path="/puzzles" element={<Puzzles />} />
              <Route path="/computer" element={<Computer />} />
              <Route path="/friends" element={<Friends />} />
              <Route path="/tournaments" element={<Tournaments />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/replay/:id" element={<Replay />} />
              <Route path="/game/:id" element={<GameScreen />} />
              <Route path="/watch/:id" element={<GameScreen />} />
            </Routes>
          </Shell>
        </BrowserRouter>
      </ChessProvider>
    </AuthProvider>
  );
}
