import type { VercelRequest, VercelResponse } from '@vercel/node';
import { list } from '@vercel/blob';

/**
 * Lists all uploaded wireless files stored in Vercel Blob.
 */
export default async function handler(_req: VercelRequest, res: VercelResponse) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    res.status(200).json({
      configured: false,
      files: [],
      message: 'Connect a Vercel Blob Store (BLOB_READ_WRITE_TOKEN) in your Vercel Project settings to enable cloud storage.',
    });
    return;
  }

  try {
    const { blobs } = await list({ prefix: 'wireless/' });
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
