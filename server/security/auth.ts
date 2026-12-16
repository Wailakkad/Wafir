import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/client.ts';
import type { AuthSession, Shop } from '../../src/shared/types.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

/** 'user' = merchant shop owner, 'admin' = platform back office. Missing kind = 'user' (legacy tokens). */
export type SessionKind = 'user' | 'admin';

interface TokenPayload {
  sub: string;
  exp: number;
  kind?: SessionKind;
}

export const ADMIN_SESSION_COOKIE = 'td_admin_session';

export function signSessionToken(
  userId: string,
  opts: { ttlSeconds?: number; kind?: SessionKind } = {}
): string {
  const payload: TokenPayload = {
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + (opts.ttlSeconds ?? 60 * 60 * 24 * 7),
    ...(opts.kind && opts.kind !== 'user' ? { kind: opts.kind } : {}),
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { ...parsed, kind: parsed.kind === 'admin' ? 'admin' : 'user' };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';');
  for (const part of cookies) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function writeSessionCookie(res: Response, name: string, token: string, maxAgeSeconds: number): void {
  const isHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https://'));
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function setSessionCookie(res: Response, token: string): void {
  writeSessionCookie(res, 'td_session', token, 60 * 60 * 24 * 7);
}

export function clearSessionCookie(res: Response): void {
  writeSessionCookie(res, 'td_session', '', 0);
}

/** Platform admin uses its own cookie so logging into /admin never logs a merchant out. */
export function setAdminSessionCookie(res: Response, token: string): void {
  writeSessionCookie(res, ADMIN_SESSION_COOKIE, token, 60 * 60 * 24 * 7);
}

export function clearAdminSessionCookie(res: Response): void {
  writeSessionCookie(res, ADMIN_SESSION_COOKIE, '', 0);
}

/** Extracts the bearer token, falling back to the named cookie. Returns whether a cookie was used. */
function readToken(req: Request, cookieName: string): { token: string | null; usedCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), usedCookie: false };
  }
  const cookieToken = parseCookieHeader(req.headers.cookie, cookieName);
  return cookieToken ? { token: cookieToken, usedCookie: true } : { token: null, usedCookie: false };
}

/** Cookie-authenticated mutating requests must be same-site (double-submit style guard). */
function rejectCrossSiteMutation(req: Request, res: Response): boolean {
  const xrw = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const originMatchesHost = Boolean(origin && host && new URL(origin).host === host);
  if (xrw !== 'TijaraDesk' && !originMatchesHost) {
    res.status(403).json({ error: 'CSRF_VALIDATION_FAILED', message: 'Requête non autorisée.' });
    return true;
  }
  return false;
}

export interface AuthedRequest extends Request {
  session?: AuthSession;
}

export interface AdminSession {
  admin: {
    id: string;
    email: string;
    full_name: string;
  };
}

export interface AdminAuthedRequest extends Request {
  adminSession?: AdminSession;
}

export async function buildAuthSession(userId: string): Promise<AuthSession | null> {
  const db = await getDb();
  const userRes = await db.query<{ id: string; email: string; full_name: string }>(
    `SELECT id, email, full_name FROM auth_users WHERE id = $1`,
    [userId]
  );
  const user = userRes.rows[0];
  if (!user) return null;

  const shopRes = await db.query<Shop>(
    `SELECT * FROM tenants WHERE owner_user_id = $1`,
    [userId]
  );

  return { user, shop: shopRes.rows[0] ?? null };
}

export async function authenticateRequest(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token, usedCookie } = readToken(req, 'td_session');

    if (!token) {
      res.status(401).json({ error: 'AUTHENTICATION_REQUIRED', message: 'Veuillez vous connecter.' });
      return;
    }

    if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      if (rejectCrossSiteMutation(req, res)) return;
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'INVALID_SESSION', message: 'Session expirée ou invalide.' });
      return;
    }

    // Platform admin tokens are not merchant sessions: no shop, no API access here.
    if (payload.kind === 'admin') {
      res.status(401).json({ error: 'INVALID_SESSION', message: 'Session expirée ou invalide.' });
      return;
    }

    const session = await buildAuthSession(payload.sub);
    if (!session) {
      res.status(401).json({ error: 'USER_NOT_FOUND', message: 'Compte introuvable.' });
      return;
    }

    req.session = session;
    next();
  } catch (err) {
    next(err);
  }
}

/** Platform back office only: requires an admin-kind token bound to a live platform_admins row. */
export async function authenticateAdminRequest(
  req: AdminAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token, usedCookie } = readToken(req, ADMIN_SESSION_COOKIE);

    if (!token) {
      res.status(401).json({ error: 'AUTHENTICATION_REQUIRED', message: 'Veuillez vous connecter.' });
      return;
    }

    if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      if (rejectCrossSiteMutation(req, res)) return;
    }

    const payload = verifySessionToken(token);
    if (!payload || payload.kind !== 'admin') {
      res.status(401).json({ error: 'INVALID_SESSION', message: 'Session expirée ou invalide.' });
      return;
    }

    const db = await getDb();
    const found = await db.query<{ id: string; email: string; full_name: string }>(
      `SELECT id, email, full_name FROM platform_admins WHERE id = $1`,
      [payload.sub]
    );
    const admin = found.rows[0];
    if (!admin) {
      res.status(401).json({ error: 'ADMIN_NOT_FOUND', message: 'Compte administrateur introuvable.' });
      return;
    }

    req.adminSession = { admin };
    next();
  } catch (err) {
    next(err);
  }
}

/** Every account owns exactly one shop; reject sessions without one. */
export function requireShop(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session?.shop) {
    res.status(403).json({ error: 'NO_SHOP', message: 'Aucun magasin associé à ce compte.' });
    return;
  }
  next();
}
