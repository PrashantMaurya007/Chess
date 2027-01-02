# Chess

Live multiplayer chess in the browser. Play a rated game, invite a friend, watch any board, train against Stockfish, and keep a profile.

**Live demo:** _deploying to Render_

## Deploy on Render

This app needs a long-running Node server because games use WebSockets. Render can host that. Vercel cannot keep the game socket open.

The repo includes `render.yaml`. A Blueprint deploy creates the web service and a free Postgres database, then serves the site on an `onrender.com` URL.

## Screenshots

![Landing](docs/screenshots/landing.png)

![Rated game](docs/screenshots/rated-game.png)

![Watch](docs/screenshots/watch.png)

![Profile](docs/screenshots/profile.png)

![Guest play](docs/screenshots/guest.png)

## Features

- Marketing landing page at `/`, lobby at `/play`
- Guest play, plus email/password accounts with hashed passwords and httpOnly session cookies
- Optional Google sign-in when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set
- Rated games with Elo, profiles, rating history, and daily / weekly / all-time leaderboards
- Random matchmaking, private invite links, reconnects, clocks, resign, draws, rematch
- Shareable watch URL `/watch/:gameId` with read-only board, clocks, moves, and spectator chat
- Play vs computer with Stockfish WASM and four strengths
- Post-game replay, PGN copy/download, and engine evaluation
- Daily puzzle with streak, friends, challenges, presence, and quick arena tournaments
- Reports, mute/block, chat profanity filter, basic anti-cheat flags, and an admin queue
- Installable PWA shell and a browser notification when it is your turn
- Dark theme by default, with a light toggle

## Architecture

```mermaid
flowchart LR
  Browser[Browser] -->|HTTPS| Server[Node HTTP + WebSocket]
  Browser -->|WSS /ws| Server
  Browser --> Engine[Stockfish worker]
  Server --> DB[(Postgres or local PGlite)]
  Server --> Games[Live games, clocks, queues]
```

The server is authoritative for online games. Accounts, ratings, history, friends, and moderation live in the database. The computer opponent and post-game analysis run in the browser.

## Run locally

```bash
npm install
npm run install:all
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). Without `DATABASE_URL`, local runs use PGlite.

## Google sign-in

The Google button stays hidden until both secrets are set.

In Google Cloud Console:

1. Create an OAuth client of type **Web application**.
2. Add authorized redirect URI `https://YOUR_LIVE_HOST/api/auth/google/callback` and, for local testing, `http://localhost:3000/api/auth/google/callback`.
3. Put the client ID in `GOOGLE_CLIENT_ID` and the client secret in `GOOGLE_CLIENT_SECRET`.
4. If the published host does not expose the public hostname, also set `PUBLIC_ORIGIN` to the live site origin, for example `https://your-app.example`.

## Tests

```bash
npm test
```

## Docker

```bash
docker build -t chess .
docker run --rm -p 3000:3000 chess
```

## License notes

Application code is MIT. The bundled Stockfish build is GPL-3.0; see `frontend/public/engine/COPYING.txt`.
