export const START_RATING = 1200;
const K = 32;

export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

export function nextRating(rating: number, opponent: number, score: 0 | 0.5 | 1): number {
  return Math.round(rating + K * (score - expectedScore(rating, opponent)));
}

export function scoresFor(winner: "white" | "black" | null): { white: 0 | 0.5 | 1; black: 0 | 0.5 | 1 } {
  if (winner === "white") return { white: 1, black: 0 };
  if (winner === "black") return { white: 0, black: 1 };
  return { white: 0.5, black: 0.5 };
}
