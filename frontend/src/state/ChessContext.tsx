import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  ClientMessage,
  GameState,
  LiveGameSummary,
  ServerMessage,
  TimeControlId,
} from "../../../shared/protocol";
import { loadName, loadSound, loadToken, saveName, saveSound, saveToken } from "../lib/storage";
import { playMoveSound } from "../lib/sounds";
import { ChessContext, type ChatLine, type ChessContextValue } from "./chessContext";

function wsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

export function ChessProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [name, setNameState] = useState(() => loadName());
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [queued, setQueued] = useState<TimeControlId | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [soundOn, setSoundState] = useState(() => loadSound());
  const socketRef = useRef<WebSocket | null>(null);
  const nameRef = useRef(name);
  const soundRef = useRef(soundOn);
  const lastHistory = useRef(0);
  const retryRef = useRef(0);

  useEffect(() => {
    nameRef.current = name;
  }, [name]);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError("Not connected to the server.");
      return;
    }
    socket.send(JSON.stringify(message));
  }, []);

  const leaveGame = useCallback(() => {
    send({ type: "leave" });
    setGame(null);
    setInviteCode(null);
    setQueued(null);
    setChat([]);
    lastHistory.current = 0;
  }, [send]);

  const setName = useCallback((next: string) => {
    setNameState(next);
    saveName(next);
  }, []);

  const setSoundOn = useCallback((on: boolean) => {
    setSoundState(on);
    saveSound(on);
  }, []);

  useEffect(() => {
    let closed = false;
    let pingTimer: number | undefined;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      const socket = new WebSocket(wsUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        retryRef.current = 0;
        setConnected(true);
        const display = nameRef.current.trim() || "Guest";
        const token = loadToken() ?? undefined;
        socket.send(JSON.stringify({ type: "hello", name: display.length >= 2 ? display : "Guest", sessionToken: token }));
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "ping", t: Date.now() }));
          }
        }, 10_000);
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        switch (message.type) {
          case "welcome":
            setPlayerId(message.playerId);
            saveToken(message.sessionToken);
            break;
          case "queued":
            setQueued(message.timeControl);
            setError(null);
            break;
          case "queue_left":
            setQueued(null);
            break;
          case "game_created":
            setInviteCode(message.inviteCode);
            setQueued(null);
            break;
          case "state": {
            setGame(message.state);
            setQueued(null);
            if (message.state.inviteCode) setInviteCode(message.state.inviteCode);
            if (message.state.history.length > lastHistory.current && soundRef.current) {
              const last = message.state.history[message.state.history.length - 1];
              if (message.state.status === "finished") playMoveSound("end");
              else if (message.state.inCheck) playMoveSound("check");
              else if (last?.captured) playMoveSound("capture");
              else playMoveSound("move");
            }
            lastHistory.current = message.state.history.length;
            if (message.state.status === "waiting") setChat([]);
            if (
              message.state.status === "playing" &&
              message.state.you === message.state.turn &&
              document.hidden &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              new Notification("Your move", { body: "It is your turn." });
            }
            break;
          }
          case "chat":
            setChat((lines) => [...lines.slice(-80), message]);
            break;
          case "game_list":
            setLiveGames(message.games);
            break;
          case "error":
            setError(message.message);
            break;
          case "left":
            setGame(null);
            setInviteCode(null);
            setChat([]);
            lastHistory.current = 0;
            break;
          default:
            break;
        }
      };

      socket.onclose = () => {
        setConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (closed) return;
        const delay = Math.min(8_000, 500 * 2 ** retryRef.current);
        retryRef.current += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    const onAuth = () => {
      socketRef.current?.close();
    };
    window.addEventListener("chess-auth", onAuth);
    connect();
    return () => {
      closed = true;
      window.removeEventListener("chess-auth", onAuth);
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!connected || name.trim().length < 2) return;
    send({ type: "hello", name: name.trim(), sessionToken: loadToken() ?? undefined });
  }, [connected, name, send]);

  const value = useMemo<ChessContextValue>(
    () => ({
      connected,
      name,
      setName,
      playerId,
      game,
      queued,
      inviteCode,
      error,
      chat,
      liveGames,
      soundOn,
      setSoundOn,
      send,
      leaveGame,
      clearError: () => setError(null),
    }),
    [connected, name, setName, playerId, game, queued, inviteCode, error, chat, liveGames, soundOn, setSoundOn, send, leaveGame],
  );

  return <ChessContext.Provider value={value}>{children}</ChessContext.Provider>;
}
