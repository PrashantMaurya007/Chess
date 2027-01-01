import { useContext } from "react";
import { ChessContext, type ChessContextValue } from "../state/chessContext";

export function useChess(): ChessContextValue {
  const value = useContext(ChessContext);
  if (!value) throw new Error("useChess must be used within ChessProvider");
  return value;
}
