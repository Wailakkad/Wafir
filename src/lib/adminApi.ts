import { apiRequest, type ApiRequestOptions } from './api.ts';

/**
 * Platform-admin HTTP client. Keeps its own token so it never shares state with
 * the merchant client in api.ts, and always skips the shared auth header.
 */
let adminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export async function adminRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  }
  return apiRequest<T>(path, { ...options, headers, skipSharedAuth: true });
}
