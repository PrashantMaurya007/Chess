import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseClientMessage, parseWireMessage } from "../../shared/protocol.js";
import { Clock } from "../src/Clock.js";
import { Game } from "../src/Game.js";

function seatedGame() {
  const game = new Game({
    white: { playerId: "w1", name: "White", connected: true },
    timeControl: "5+0",
    initialMs: 5_000,
    incrementMs: 0,
  });
  game.sitBlack({ playerId: "b1", name: "Black", connected: true });
  return game;
}

describe("protocol", () => {
  it("accepts a top-level move and a nested payload is rejected", () => {
    const ok = parseClientMessage({ type: "move", from: "e2", to: "e4" });
    assert.equal("error" in ok, false);
    const nested = parseClientMessage({ type: "move", payload: { move: { from: "e2", to: "e4" } } });
    assert.equal("error" in nested, true);
  });

  it("rejects oversized or invalid JSON", () => {
    assert.equal("error" in parseWireMessage("{"), true);
    assert.equal("error" in parseWireMessage("x".repeat(5000)), true);
  });
});

describe("clock", () => {
  it("counts down only the running side and applies increment", () => {
    const clock = new Clock(10_000, 2_000, 0);
    clock.start("white", 0);
    clock.onMove("white", 1_500);
    const snap = clock.snapshot(1_500);
    assert.equal(snap.whiteMs, 10_500);
    assert.equal(snap.blackMs, 10_000);
    assert.equal(snap.running, "black");
  });
});

describe("game rules", () => {
  it("uses chess.turn so black can move after white", () => {
    const game = seatedGame();
    assert.equal(game.applyMove("w1", "e2", "e4", undefined).ok, true);
    const black = game.applyMove("b1", "e7", "e5", undefined);
    assert.equal(black.ok, true);
    assert.equal(game.history.length, 2);
    assert.equal(game.turn(), "white");
  });

  it("rejects a move from the player whose turn it is not", () => {
    const game = seatedGame();
    const result = game.applyMove("b1", "e7", "e5", undefined);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "not_your_turn");
  });

  it("detects fools mate as checkmate", () => {
    const game = seatedGame();
    assert.equal(game.applyMove("w1", "f2", "f3", undefined).ok, true);
    assert.equal(game.applyMove("b1", "e7", "e5", undefined).ok, true);
    assert.equal(game.applyMove("w1", "g2", "g4", undefined).ok, true);
    assert.equal(game.applyMove("b1", "d8", "h4", undefined).ok, true);
    assert.equal(game.status, "finished");
    assert.equal(game.result?.reason, "checkmate");
    assert.equal(game.result?.winner, "black");
  });

  it("requires a promotion piece", () => {
    const game = new Game({
      white: { playerId: "w1", name: "White", connected: true },
      timeControl: "5+0",
      fen: "7k/4P3/8/8/8/8/8/4K3 w - - 0 1",
    });
    game.sitBlack({ playerId: "b1", name: "Black", connected: true });
    const missing = game.applyMove("w1", "e7", "e8", undefined);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.code, "promotion_required");
    assert.equal(game.applyMove("w1", "e7", "e8", "q").ok, true);
    assert.equal(game.history[0]?.san.startsWith("e8=Q"), true);
  });

  it("ends on timeout for the flagged player", () => {
    const game = seatedGame();
    game.clock.whiteMs = 10;
    game.clock.updatedAt = Date.now() - 50;
    game.clock.running = "white";
    assert.equal(game.flagIfTimedOut(), true);
    assert.equal(game.result?.reason, "timeout");
    assert.equal(game.result?.winner, "black");
  });

  it("supports resign and draw agreement", () => {
    const game = seatedGame();
    assert.equal(game.offerDraw("w1").ok, true);
    assert.equal(game.acceptDraw("b1").ok, true);
    assert.equal(game.result?.reason, "draw_agreement");

    const resigned = seatedGame();
    assert.equal(resigned.resign("w1").ok, true);
    assert.equal(resigned.result?.winner, "black");
    assert.equal(resigned.result?.reason, "resign");
  });
});
