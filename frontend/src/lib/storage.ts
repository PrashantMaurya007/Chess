const NAME_KEY = "chess.displayName";
const TOKEN_KEY = "chess.sessionToken";
const SOUND_KEY = "chess.sound";

export function loadName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}

export function loadToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function loadSound(): boolean {
  return localStorage.getItem(SOUND_KEY) !== "off";
}

export function saveSound(on: boolean): void {
  localStorage.setItem(SOUND_KEY, on ? "on" : "off");
}
