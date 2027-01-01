# Chess

Live multiplayer chess in the browser. Two people anywhere can sit down at the same board: random matchmaking, private invite links, clocks, chat, spectators, and reconnects.

**Live demo:** _pending publish — confirm the Publish card to put this online_

## Screenshots

![Lobby](docs/screenshots/lobby.png)

![Live game](docs/screenshots/live-game.png)

![Checkmate](docs/screenshots/checkmate.png)

![Reconnect](docs/screenshots/reconnect.png)

![Timeout](docs/screenshots/timeout.png)

## Features

- Guest play with a display name — no account required
- Random matchmaking by time control (`1+0`, `3+2`, `5+0`, `10+0`)
- Private games with a 6-character invite code and shareable link
- Spectator mode and a live-games list
- Authoritative server: every move is validated with `chess.js` using the side to move
- Chess clocks with increment, timeout, resign, draw offers, and rematch
- Game-over detection for checkmate, stalemate, threefold repetition, fifty-move, and insufficient material
- Promotion picker, legal-move hints, last-move highlight, captured pieces, SAN move list
- Board flip, optional sounds, in-game chat, mobile layout
- Reconnect within a grace period using a session token; heartbeats and abandoned-game cleanup
- One process serves the React UI and the WebSocket API on the same port

## Architecture

```mermaid
flowchart LR
  BrowserA[Player A browser] -->|WSS /ws| Server[Node HTTP + WebSocket]
  BrowserB[Player B browser] -->|WSS /ws| Server
  Spectator[Spectator] -->|WSS /ws| Server
  Server --> Games[In-memory games, clocks, queues]
  Server --> Static[frontend/dist]
  BrowserA -->|HTTPS| Static
```

The client never decides the position. It sends typed messages (`move`, `queue`, `resign`, …). The server parses them with a shared protocol module, applies legal chess rules, updates clocks, and broadcasts a full `state` snapshot.

Shared types live in `shared/protocol.ts` and are used by both the Vite app and the Node server.

## Run locally

Requirements: Node 20+.

```bash
npm run install:all
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). Health check: [http://localhost:3000/health](http://localhost:3000/health).

For development with hot reload:

```bash
npm run install:all
npm run dev
```

The Vite app runs on port 5173 and proxies `/ws` to the game server on port 3000.

## Tests

```bash
npm test
```

Unit tests cover turn order, promotion, checkmate, clocks, resign, and draws. Integration tests open real WebSocket clients against the server for matchmaking, private invites, moves from both sides, and reconnect.

## Docker

```bash
docker build -t chess .
docker run --rm -p 3000:3000 chess
```

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP and WebSocket port |
| `HOST` | `0.0.0.0` | Bind address |
| `STATIC_DIR` | auto-detected `frontend/dist` | Built UI files |
| `CHESS_GRACE_MS` | `60000` | Reconnect grace period |
| `CHESS_HEARTBEAT_MS` | `15000` | Ping interval |

See `.env.example`.

## Protocol notes

Moves are sent at the top level:

```json
{ "type": "move", "from": "e2", "to": "e4" }
```

The original tutorial client nested the move under `payload`, and the server decided whose turn it was from the number of legal moves. Both of those bugs are gone: the server reads `from`/`to` on the message and uses `chess.turn()`.

## Project layout

```
shared/protocol.ts     Typed client/server messages and validators
backend/src            Authoritative game server
frontend/src           React UI
```

## License

MIT
