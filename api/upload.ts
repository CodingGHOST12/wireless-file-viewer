import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import type { ApiRequest, ApiResponse } from './_auth.js';

/**
 * Generates secure client-side multipart upload tokens for Vercel Blob.
 * Supports ANY file type (PDF, images, ZIP, PPT/PPTX, XLS/XLSX, DOC/DOCX, TXT, video, audio, CAD, etc.)
 * and bypasses the 4.5 MB serverless body size limit.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  // Lightweight diagnostic endpoint so UI & users can check if Blob is connected
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      hint: process.env.BLOB_READ_WRITE_TOKEN
        ? 'Vercel Blob token detected.'
        : 'BLOB_READ_WRITE_TOKEN is missing. Go to Vercel -> Storage -> Create Blob Store -> Connect to Project -> Redeploy.',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    res.status(503).json({
      error: 'BLOB_READ_WRITE_TOKEN is not configured yet. Connect a Vercel Blob Store in Vercel Dashboard and Redeploy.',
    });
    return;
  }

  try {
    const rawBody = req.body;
    const body = (typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request: req,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith('wireless/')) {
          throw new Error('Uploads must be stored under the wireless/ prefix.');
        }
        return {
          // Omit allowedContentTypes so ANY file extension/MIME (including CAD, empty MIME, ZIP, Office) succeeds
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async ({ blob }) => {
        console.log('Wireless file uploaded:', blob.pathname, blob.url);
      },
    });
    res.status(200).json(jsonResponse);
  } catch (err) {
    console.error('Upload token error:', err);
    res.status(400).json({ error: (err as Error).message });
  }
}
