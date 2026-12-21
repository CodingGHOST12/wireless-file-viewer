import { list } from '@vercel/blob';
import { getBlobToken, isAuthenticated, isBlobConfigured, type ApiRequest, type ApiResponse } from './_auth.js';

function withDownloadParam(url: string): string {
  return url + (url.includes('?') ? '&' : '?') + 'download=1';
}

/**
 * Lists all uploaded wireless files stored in Vercel Blob (cursor-paginated).
 * Returns native CDN `downloadUrl` (?download=1) so large files stream straight
 * from Vercel's edge with Content-Disposition: attachment (no serverless limits).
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
    const allBlobs: Awaited<ReturnType<typeof list>>['blobs'] = [];
    let cursor: string | undefined;
    do {
      const page = await list({
        prefix: 'wireless/',
        limit: 1000,
        ...(cursor ? { cursor } : {}),
        ...(token ? { token } : {}),
      });
      allBlobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor && allBlobs.length < 5000);

    const files = allBlobs
      .map((b) => {
        const cleanName = b.pathname.replace(/^wireless\//, '');
        return {
          name: cleanName,
          pathname: b.pathname,
          url: b.url,
          downloadUrl: b.downloadUrl || withDownloadParam(b.url),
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
