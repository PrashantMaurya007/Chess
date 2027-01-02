import { createContext } from "react";
import type {
  ClientMessage,
  GameState,
  LiveGameSummary,
  TimeControlId,
} from "../../../shared/protocol";

export type ChatLine = { from: string; name: string; text: string; at: number };

export type ChessContextValue = {
  connected: boolean;
  name: string;
  setName: (name: string) => void;
  playerId: string | null;
  game: GameState | null;
  queued: TimeControlId | null;
  inviteCode: string | null;
  error: string | null;
  chat: ChatLine[];
  liveGames: LiveGameSummary[];
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
  send: (message: ClientMessage) => void;
  leaveGame: () => void;
  clearError: () => void;
};

export const ChessContext = createContext<ChessContextValue | null>(null);
