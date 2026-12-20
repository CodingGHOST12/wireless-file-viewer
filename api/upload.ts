import { issueSignedToken } from '@vercel/blob';
import { handleUploadPresigned, type HandleUploadPresignedBody } from '@vercel/blob/client';
import { getBlobToken, getBlobTokenInfo, isBlobConfigured, readJsonBody, type ApiRequest, type ApiResponse } from './_auth.js';

/**
 * Generates short-lived presigned upload URLs for Vercel Blob using modern OIDC
 * (BLOB_STORE_ID + BLOB_WEBHOOK_PUBLIC_KEY) or static BLOB_READ_WRITE_TOKEN.
 * Supports ANY file type (PDF, images, ZIP, PPT, Excel, Word, TXT, video, audio, CAD, etc.).
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  const info = getBlobTokenInfo();

  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      blobConfigured: info.mode !== 'none',
      authMode: info.mode,
      tokenEnvName: info.envName || null,
      detectedBlobEnvKeys: info.candidateKeys,
      hint:
        info.mode !== 'none'
          ? `Vercel Blob connected via ${info.envName}.`
          : 'No Blob store connected. Go to Vercel -> Storage -> Create Blob Store -> Connect to Project (Production) -> Redeploy.',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!isBlobConfigured()) {
    res.status(503).json({
      error: 'Blob storage is not connected to this deployment yet. Connect Vercel Blob Store (Production) and Redeploy.',
    });
    return;
  }

  try {
    const body = await readJsonBody<HandleUploadPresignedBody>(req);
    const staticToken = getBlobToken();
    const jsonResponse = await handleUploadPresigned({
      body,
      request: req,
      webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
      getSignedToken: async (pathname) => {
        if (!pathname.startsWith('wireless/')) {
          throw new Error('Uploads must be stored under the wireless/ prefix.');
        }
        const token = await issueSignedToken({
          pathname,
          operations: ['put'],
          validUntil: Date.now() + 10 * 60 * 1000,
          ...(staticToken ? { token: staticToken } : {}),
        });
        return {
          token,
          urlOptions: {
            addRandomSuffix: true,
          },
        };
      },
      onUploadCompleted: async ({ blob }) => {
        console.log('Wireless file uploaded:', blob.pathname, blob.url);
      },
    });
    res.status(200).json(jsonResponse);
  } catch (err) {
    console.error('Presigned upload error:', err);
    res.status(400).json({ error: (err as Error).message });
  }
}
