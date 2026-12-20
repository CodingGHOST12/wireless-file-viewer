import type { VercelRequest, VercelResponse } from '@vercel/node';
import { del } from '@vercel/blob';
import { isAuthenticated } from './_auth.js';

/**
 * Deletes an uploaded file from Vercel Blob storage.
 * Protected: requires valid admin login session.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'DELETE' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!isAuthenticated(req)) {
    res.status(401).json({ error: 'Admin login required to delete files.' });
    return;
  }

  const url = String(req.body?.url || req.query?.url || '').trim();
  if (!url) {
    res.status(400).json({ error: 'Missing file URL.' });
    return;
  }

  try {
    await del(url);
    res.status(200).json({ deleted: true, url });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}
