import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { list, put } from '@vercel/blob';

export interface ApiRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => ApiResponse;
}

export const SESSION_COOKIE = 'wfv_session';
const AUTH_BLOB_PATH = '_system/auth_config.json';

/**
 * Resolves the Vercel Blob token automatically whether it is named
 * BLOB_READ_WRITE_TOKEN or uses a Vercel Storage custom prefix (*_READ_WRITE_TOKEN).
 * Never exposes or logs the secret value.
 */
export function getBlobTokenInfo(): {
  token?: string;
  envName?: string;
  mode: 'token' | 'oidc' | 'none';
  candidateKeys: string[];
} {
  const keys = Object.keys(process.env);
  const tokenKeys = keys.filter((k) => /READ_WRITE_TOKEN|BLOB/i.test(k));
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return { token: process.env.BLOB_READ_WRITE_TOKEN, envName: 'BLOB_READ_WRITE_TOKEN', mode: 'token', candidateKeys: tokenKeys };
  }
  for (const k of tokenKeys) {
    const v = process.env[k];
    if (v && v.trim() && (k.endsWith('_READ_WRITE_TOKEN') || v.startsWith('vercel_blob_rw_'))) {
      return { token: v.trim(), envName: k, mode: 'token', candidateKeys: tokenKeys };
    }
  }
  if (process.env.BLOB_STORE_ID) {
    return { envName: 'BLOB_STORE_ID (OIDC)', mode: 'oidc', candidateKeys: tokenKeys };
  }
  return { mode: 'none', candidateKeys: tokenKeys };
}

export function getBlobToken(): string | undefined {
  return getBlobTokenInfo().token;
}

export function isBlobConfigured(): boolean {
  return getBlobTokenInfo().mode !== 'none';
}

// Built-in salted scrypt hashes (no plaintext credentials stored in source code)
const DEFAULT_AUTH = {
  userSalt: 'bdd444d075a4068eb9d6d7a5c4185d4a',
  userHash: 'a45bd9cf87b1d3eca570ed9e3fcc1e230fd36333e30fc3115535260a0e23f5dd0a92bb89636ece42f4ab08759f9b098aca75ad10cea5c594bbeb030ecff9c3c8',
  passSalt: '0b9f169aa7f4b42ba06cb8bd0f1997de',
  passHash: '4cb50b24775ed8c1067bf81057fe14b4abd393f6d95ca6debb244e7f8220f80e05f4427ffbb1ca309639a9fbe89d4c915cfc26c1d434baa33399f9c6869514c9',
};

export interface StoredAuth {
  userSalt: string;
  userHash: string;
  passSalt: string;
  passHash: string;
  updatedAt?: string;
}

export function hashField(value: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(value, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyField(value: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(String(value || ''), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function loadActiveAuth(): Promise<StoredAuth> {
  if (isBlobConfigured()) {
    const token = getBlobToken();
    try {
      const { blobs } = await list(token ? { prefix: AUTH_BLOB_PATH, limit: 1, token } : { prefix: AUTH_BLOB_PATH, limit: 1 });
      if (blobs.length > 0) {
        const res = await fetch(blobs[0].url, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as Partial<StoredAuth>;
          if (data.userSalt && data.userHash && data.passSalt && data.passHash) {
            return data as StoredAuth;
          }
        }
      }
    } catch {
      // Fallback safely to env or built-in hashes
    }
  }
  return DEFAULT_AUTH;
}

export async function saveActiveAuth(newUser: string, newPass: string): Promise<StoredAuth> {
  const token = getBlobToken();
  const u = hashField(newUser);
  const p = hashField(newPass);
  const record: StoredAuth = {
    userSalt: u.salt,
    userHash: u.hash,
    passSalt: p.salt,
    passHash: p.hash,
    updatedAt: new Date().toISOString(),
  };
  await put(
    AUTH_BLOB_PATH,
    JSON.stringify(record),
    token
      ? { access: 'public', addRandomSuffix: false, contentType: 'application/json', token }
      : { access: 'public', addRandomSuffix: false, contentType: 'application/json' }
  );
  return record;
}

function getSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    crypto.createHash('sha256').update(`wfv:${DEFAULT_AUTH.passHash}:session-v2`).digest('hex')
  );
}

export async function checkCredentials(username: string, password: string): Promise<boolean> {
  const uIn = String(username || '');
  const pIn = String(password || '');
  const active = await loadActiveAuth();

  // If no custom Blob override exists yet and env vars are explicitly configured, accept them
  if (!active.updatedAt && process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
    const eu = Buffer.from(process.env.ADMIN_USERNAME);
    const ep = Buffer.from(process.env.ADMIN_PASSWORD);
    const iu = Buffer.from(uIn);
    const ip = Buffer.from(pIn);
    if (iu.length === eu.length && ip.length === ep.length) {
      return crypto.timingSafeEqual(iu, eu) && crypto.timingSafeEqual(ip, ep);
    }
    return false;
  }

  return (
    verifyField(uIn, active.userSalt, active.userHash) &&
    verifyField(pIn, active.passSalt, active.passHash)
  );
}

export function createSessionToken(username: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24;
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Boolean(data.u) && typeof data.exp === 'number' && Date.now() < data.exp;
  } catch {
    return false;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function isAuthenticated(req: ApiRequest): boolean {
  const token = parseCookie(req.headers.cookie, SESSION_COOKIE);
  return verifySessionToken(token);
}

export function setSessionCookie(req: ApiRequest, res: ApiResponse, token: string): void {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
  const secure = isHttps ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`
  );
}

export function clearSessionCookie(res: ApiResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export async function readJsonBody<T = Record<string, unknown>>(req: ApiRequest): Promise<T> {
  if (req.body && typeof req.body === 'object') return req.body as T;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body) as T;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}
