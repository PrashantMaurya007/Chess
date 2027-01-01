export type Puzzle = {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
};

// Small subset of positions in the style of the Lichess puzzle database (CC0).
// Each line is a mate or tactic; the first move is the solver's.
export const PUZZLES: Puzzle[] = [
  { id: "p01", fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", moves: ["e1e8"], rating: 800, themes: ["mate", "backRank"] },
  { id: "p02", fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", moves: ["h5f7"], rating: 900, themes: ["mate"] },
  { id: "p03", fen: "rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3", moves: ["f3e5"], rating: 700, themes: ["hanging"] },
  { id: "p04", fen: "2r3k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1", moves: ["c1c8"], rating: 850, themes: ["mate"] },
  { id: "p05", fen: "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", moves: ["f7g7"], rating: 600, themes: ["mate"] },
  { id: "p06", fen: "5rk1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", moves: ["e1e8"], rating: 820, themes: ["mate"] },
  { id: "p07", fen: "r2qkb1r/ppp2ppp/2n5/3np1B1/2B5/5N2/PPP2PPP/RN1QK2R w KQkq - 0 7", moves: ["c4d5"], rating: 1100, themes: ["capture"] },
  { id: "p08", fen: "6k1/5p1p/6p1/8/8/6P1/5P1P/4R1K1 w - - 0 1", moves: ["e1e8"], rating: 780, themes: ["mate"] },
  { id: "p09", fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5", moves: ["c1g5"], rating: 950, themes: ["pin"] },
  { id: "p10", fen: "3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", moves: ["d1d8"], rating: 800, themes: ["mate"] },
  { id: "p11", fen: "rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 1 3", moves: ["d1h5"], rating: 1000, themes: ["attack"] },
  { id: "p12", fen: "4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1", moves: ["e2e7"], rating: 500, themes: ["mate"] },
];

export function puzzleForDate(date = new Date()): Puzzle {
  const key = date.toISOString().slice(0, 10);
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PUZZLES[hash % PUZZLES.length]!;
}

export function todayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
