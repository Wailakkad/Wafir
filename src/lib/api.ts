export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export type ApiRequestOptions = RequestInit & {
  /** Ignore the shared merchant token — used by the platform-admin client, which has its own. */
  skipSharedAuth?: boolean;
};

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError(0, 'OFFLINE', 'Connexion Internet requise pour enregistrer.');
  }

  const { skipSharedAuth, ...rest } = options;
  const headers = new Headers(rest.headers);
  if (!headers.has('Content-Type') && rest.body && typeof rest.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'TijaraDesk');
  if (!skipSharedAuth && inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...rest,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let code = 'API_ERROR';
    let message = 'Une erreur est survenue.';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { error?: string; message?: string };
      code = data.error || code;
      message = data.message || message;
    }
    throw new ApiError(res.status, code, message);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
