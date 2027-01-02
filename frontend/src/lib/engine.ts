export type EngineLine = { bestMove: string | null; scoreCp: number | null; mate: number | null };

let worker: Worker | null = null;
let ready: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    worker = new Worker("/engine/stockfish-19-lite-single.js");
    const onMessage = (event: MessageEvent<string>) => {
      if (String(event.data).includes("uciok")) {
        worker?.removeEventListener("message", onMessage);
        resolve(worker!);
      }
    };
    worker.addEventListener("message", onMessage);
    const timer = window.setTimeout(() => reject(new Error("Engine failed to load")), 12_000);
    worker.addEventListener("error", () => {
      window.clearTimeout(timer);
      reject(new Error("Engine failed to load"));
    });
    worker.addEventListener("message", (event: MessageEvent<string>) => {
      if (String(event.data).includes("uciok")) window.clearTimeout(timer);
    });
    worker.postMessage("uci");
  });
  return ready;
}

export async function analyzeFen(fen: string, depth: number): Promise<EngineLine> {
  const engine = await getWorker();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      engine.removeEventListener("message", onMessage);
      reject(new Error("Engine timed out"));
    }, 20_000);
    let scoreCp: number | null = null;
    let mate: number | null = null;
    const onMessage = (event: MessageEvent<string>) => {
      const line = String(event.data);
      const cp = line.match(/score cp (-?\d+)/);
      const mateMatch = line.match(/score mate (-?\d+)/);
      if (cp) scoreCp = Number(cp[1]);
      if (mateMatch) mate = Number(mateMatch[1]);
      if (line.startsWith("bestmove")) {
        window.clearTimeout(timer);
        engine.removeEventListener("message", onMessage);
        const best = line.split(" ")[1] ?? null;
        resolve({ bestMove: best && best !== "(none)" ? best : null, scoreCp, mate });
      }
    };
    engine.addEventListener("message", onMessage);
    engine.postMessage("ucinewgame");
    engine.postMessage(`position fen ${fen}`);
    engine.postMessage(`go depth ${depth}`);
  });
}

export const ENGINE_LEVELS = [
  { id: "easy", label: "Easy", depth: 2 },
  { id: "medium", label: "Medium", depth: 6 },
  { id: "hard", label: "Hard", depth: 10 },
  { id: "max", label: "Maximum", depth: 14 },
] as const;
