import { list } from '@vercel/blob';
import { getBlobToken, isAuthenticated, isBlobConfigured, type ApiRequest, type ApiResponse } from './_auth.js';

/**
 * Lists all uploaded wireless files stored in Vercel Blob.
 * Protected: requires valid admin login session.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!isAuthenticated(req)) {
    res.status(401).json({ error: 'Admin login required to view or download files.' });
    return;
  }

  if (!isBlobConfigured()) {
    res.status(200).json({
      configured: false,
      files: [],
      message: 'Connect a Vercel Blob Store in your Vercel Project settings and Redeploy to enable cloud storage.',
    });
    return;
  }

  const token = getBlobToken();
  try {
    const { blobs } = await list(token ? { prefix: 'wireless/', token } : { prefix: 'wireless/' });
    const files = blobs
      .map((b) => {
        const cleanName = b.pathname.replace(/^wireless\//, '');
        return {
          name: cleanName,
          pathname: b.pathname,
          url: b.url,
          size: b.size,
          uploadedAt: b.uploadedAt,
        };
      })
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());

    res.status(200).json({
      configured: true,
      files,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}
