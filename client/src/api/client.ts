export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Every request rides the httpOnly `token` cookie the API set at login —
 * `credentials: "include"` is the whole auth mechanism here.
 *
 * The token is deliberately NOT kept in localStorage or any other JS-readable
 * place. The server marks that cookie httpOnly precisely so a script can't read
 * it; copying it into localStorage would hand it straight back to any XSS on
 * the page and make httpOnly pointless. The cost is that JS can't inspect the
 * session directly — `GET /auth/me` is how the app recovers who it is on load.
 */
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (res.status === 204) return undefined as T;

  const data = (await res.json().catch(() => ({}))) as { error?: string };

  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? res.statusText);
  }

  return data as T;
}
