export type AuthUser = {
  id: string;
  email: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  isAdmin: boolean;
  flagged: boolean;
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || "Request failed");
  return body;
}
