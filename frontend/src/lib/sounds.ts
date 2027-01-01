let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  return ctx;
}

function beep(frequency: number, duration: number, gain = 0.04): void {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.frequency.value = frequency;
  osc.type = "triangle";
  amp.gain.value = gain;
  osc.connect(amp);
  amp.connect(ac.destination);
  osc.start();
  amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
  osc.stop(ac.currentTime + duration);
}

export function playMoveSound(kind: "move" | "capture" | "check" | "end"): void {
  if (kind === "end") {
    beep(220, 0.18, 0.05);
    return;
  }
  if (kind === "check") {
    beep(520, 0.12, 0.05);
    return;
  }
  if (kind === "capture") {
    beep(180, 0.09, 0.05);
    return;
  }
  beep(340, 0.06, 0.035);
}
