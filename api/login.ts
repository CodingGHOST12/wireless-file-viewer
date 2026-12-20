import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkCredentials, createSessionToken, setSessionCookie } from './_auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { username, password } = (req.body || {}) as { username?: string; password?: string };
  const valid = await checkCredentials(String(username || ''), String(password || ''));
  if (!valid) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  const token = createSessionToken(String(username));
  setSessionCookie(req, res, token);
  res.status(200).json({ ok: true, username: String(username) });
}
