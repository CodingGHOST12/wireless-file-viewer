import { clearSessionCookie, type ApiRequest, type ApiResponse } from './_auth.js';

export default async function handler(_req: ApiRequest, res: ApiResponse) {
  clearSessionCookie(res);
  res.status(200).json({ ok: true });
}
