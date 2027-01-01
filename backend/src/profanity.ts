const WORDS = ["fuck", "shit", "bitch", "asshole", "bastard", "dick", "cunt"];

export function filterProfanity(text: string): string {
  let out = text;
  for (const word of WORDS) {
    const re = new RegExp(`\\b${word}\\b`, "gi");
    out = out.replace(re, "*".repeat(word.length));
  }
  return out;
}
