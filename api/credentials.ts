import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkCredentials,
  createSessionToken,
  isAuthenticated,
  saveActiveAuth,
  setSessionCookie,
} from './_auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!isAuthenticated(req)) {
    res.status(401).json({ error: 'Admin login required.' });
    return;
  }

  const { currentUsername, currentPassword, newUsername, newPassword } = (req.body || {}) as {
    currentUsername?: string;
    currentPassword?: string;
    newUsername?: string;
    newPassword?: string;
  };

  if (!currentUsername || !currentPassword || !newUsername || !newPassword) {
    res.status(400).json({ error: 'All fields are required.' });
    return;
  }

  if (String(newUsername).trim().length < 3 || String(newPassword).length < 6) {
    res.status(400).json({ error: 'Username must be >= 3 chars and password >= 6 chars.' });
    return;
  }

  const valid = await checkCredentials(String(currentUsername), String(currentPassword));
  if (!valid) {
    res.status(401).json({ error: 'Current username or password is incorrect.' });
    return;
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    res.status(503).json({
      error: 'Connect Vercel Blob Storage (BLOB_READ_WRITE_TOKEN) to persist credential changes online.',
    });
    return;
  }

  try {
    await saveActiveAuth(String(newUsername).trim(), String(newPassword));
    const token = createSessionToken(String(newUsername).trim());
    setSessionCookie(req, res, token);
    res.status(200).json({ ok: true, username: String(newUsername).trim() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}
