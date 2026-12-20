# Wireless File Viewer (Vercel Blob Easy-Share)

A clean, simple **Vercel-ready** web app to upload, preview, share, and download almost any file wirelessly (**PDF, PNG, JPG, WEBP, GIF, ZIP, PPT/PPTX, Excel XLS/XLSX, Word DOC/DOCX, TXT/CSV/JSON, Video, Audio, and binary files**).

## Deploy to Vercel (3 Steps)
1. Push this `Wireless File Viewer` folder to a GitHub repo and import it in **Vercel**.
2. In your Vercel Project → **Storage**, create a **Vercel Blob Store** (this automatically sets `BLOB_READ_WRITE_TOKEN`).
3. Click **Deploy**. Large files (`>4 MB`, including `.zip` archives and videos) upload directly to Vercel Blob CDN using multipart client uploads.

## Included Endpoints
- `GET /api/files` — Lists all uploaded files under `wireless/`.
- `POST /api/upload` — Issues client-side multipart upload tokens for Vercel Blob.
- `DELETE /api/delete` — Deletes a file by URL.
