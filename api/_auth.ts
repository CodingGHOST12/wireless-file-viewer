import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export const SESSION_COOKIE = 'wfv_session';

const getAdminUser = () => process.env.ADMIN_USERNAME || 'admin';
const getAdminPass = () => process.env.ADMIN_PASSWORD || 'AdminWell';
const getSecret = () =>
  process.env.AUTH_SECRET ||
  crypto.createHash('sha256').update(`wfv:${getAdminUser()}:${getAdminPass()}:v1`).digest('hex');

export function checkCredentials(username: string, password: string): boolean {
  const u = Buffer.from(String(username || ''));
  const expectedU = Buffer.from(getAdminUser());
  const p = Buffer.from(String(password || ''));
  const expectedP = Buffer.from(getAdminPass());
  if (u.length !== expectedU.length || p.length !== expectedP.length) return false;
  return crypto.timingSafeEqual(u, expectedU) && crypto.timingSafeEqual(p, expectedP);
}

export function createSessionToken(username: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24; // 24 hours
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

export function isAuthenticated(req: VercelRequest): boolean {
  const token = parseCookie(req.headers.cookie, SESSION_COOKIE);
  return verifySessionToken(token);
}

export function setSessionCookie(req: VercelRequest, res: VercelResponse, token: string): void {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
  const secure = isHttps ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`
  );
}

export function clearSessionCookie(res: VercelResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}
