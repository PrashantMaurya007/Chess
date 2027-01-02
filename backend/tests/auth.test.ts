import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createAppServer } from "../src/index.js";
import { nextRating } from "../src/elo.js";
import { hashPassword, verifyPassword } from "../src/auth.js";
import { puzzleForDate, PUZZLES } from "../src/puzzles.js";
import { Chess } from "chess.js";

describe("passwords and elo", () => {
  it("hashes and verifies a password", async () => {
    const hash = await hashPassword("correct horse");
    assert.equal(await verifyPassword("correct horse", hash), true);
    assert.equal(await verifyPassword("wrong", hash), false);
  });

  it("moves ratings toward the result", () => {
    assert.equal(nextRating(1200, 1200, 1) > 1200, true);
    assert.equal(nextRating(1200, 1200, 0) < 1200, true);
  });

  it("ships legal daily puzzles", () => {
    for (const puzzle of PUZZLES) {
      const chess = new Chess(puzzle.fen);
      const move = puzzle.moves[0]!;
      const played = chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
      assert.ok(played);
    }
    assert.ok(puzzleForDate(new Date("2027-01-01")).id);
  });
});

describe("auth api", () => {
  let port = 0;
  let close: () => Promise<void>;

  before(async () => {
    process.env.CHESS_PGLITE_MEMORY = "1";
    const app = await createAppServer();
    app.manager.start();
    await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", () => resolve()));
    const address = app.server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    port = address.port;
    close = () =>
      new Promise((resolve) => {
        app.manager.stop();
        for (const client of app.wss.clients) client.terminate();
        app.wss.close();
        app.server.closeAllConnections();
        app.server.close(() => resolve());
      });
  });

  after(async () => {
    await close();
  });

  it("signs up, reads the session, and rejects a bad password", async () => {
    const signup = await fetch(`http://127.0.0.1:${port}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "ada@example.com", username: "ada_chess", password: "password1" }),
    });
    assert.equal(signup.status, 200);
    const cookie = signup.headers.get("set-cookie");
    assert.ok(cookie?.includes("HttpOnly"));
    const me = await fetch(`http://127.0.0.1:${port}/api/auth/me`, { headers: { cookie: cookie ?? "" } });
    const body = (await me.json()) as { user: { username: string; rating: number } };
    assert.equal(body.user.username, "ada_chess");
    assert.equal(body.user.rating, 1200);

    const bad = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "ada@example.com", password: "nope-nope" }),
    });
    assert.equal(bad.status, 401);
  });

  it("hides Google sign-in when credentials are unset", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/providers`);
    const body = (await res.json()) as { google: boolean };
    assert.equal(body.google, false);
  });
});
