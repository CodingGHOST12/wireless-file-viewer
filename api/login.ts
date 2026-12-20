import { checkCredentials, createSessionToken, readJsonBody, setSessionCookie, type ApiRequest, type ApiResponse } from './_auth.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { username, password } = await readJsonBody<{ username?: string; password?: string }>(req);
  const valid = await checkCredentials(String(username || ''), String(password || ''));
  if (!valid) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  const token = createSessionToken(String(username));
  setSessionCookie(req, res, token);
  res.status(200).json({ ok: true, username: String(username) });
}
