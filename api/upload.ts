import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { getBlobToken, getBlobTokenInfo, readJsonBody, type ApiRequest, type ApiResponse } from './_auth.js';

/**
 * Generates secure client-side multipart upload tokens for Vercel Blob.
 * Supports ANY file type (PDF, images, ZIP, PPT/PPTX, XLS/XLSX, DOC/DOCX, TXT, video, audio, CAD, etc.)
 * and bypasses the 4.5 MB serverless body size limit.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  const info = getBlobTokenInfo();

  // Lightweight diagnostic endpoint so UI & users can check if Blob is connected (never exposes secret values)
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      blobConfigured: Boolean(info.token),
      tokenEnvName: info.envName || null,
      detectedBlobEnvKeys: info.candidateKeys,
      hint: info.token
        ? `Vercel Blob connected via ${info.envName}.`
        : 'No Blob token found in this deployment env. Verify Storage -> Blob -> Connect to Project (Production) -> Redeploy.',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const token = getBlobToken();
  if (!token) {
    res.status(503).json({
      error: 'Blob token is not attached to this deployment yet. Connect Vercel Blob Store (Production) and Redeploy.',
    });
    return;
  }

  try {
    const body = await readJsonBody<HandleUploadBody>(req);
    const jsonResponse = await handleUpload({
      body,
      request: req,
      token,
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
