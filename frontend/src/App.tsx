import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Landing } from "./screens/Landing";
import { GameScreen } from "./screens/Game";
import { ChessProvider } from "./state/ChessContext";
import "./index.css";

export default function App() {
  return (
    <ChessProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/invite/:code" element={<Landing />} />
          <Route path="/game/:id" element={<GameScreen />} />
          <Route path="/watch/:id" element={<GameScreen />} />
        </Routes>
      </BrowserRouter>
    </ChessProvider>
  );
}
