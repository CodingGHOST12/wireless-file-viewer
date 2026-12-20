# Wireless File Viewer (Vercel Blob Easy-Share)

A clean, simple **Vercel-ready** web app to upload, preview, share, and download almost any file wirelessly (**PDF, PNG, JPG, WEBP, GIF, ZIP, PPT/PPTX, Excel XLS/XLSX, Word DOC/DOCX, TXT/CSV/JSON, Video, Audio, and binary files**).

## Deploy to Vercel (3 Steps)
1. Push this `Wireless File Viewer` folder to a GitHub repo and import it in **Vercel**.
2. In your Vercel Project → **Storage**, create a **Vercel Blob Store** (this automatically sets `BLOB_READ_WRITE_TOKEN`).
3. Click **Deploy**. Large files (`>4 MB`, including `.zip` archives and videos) upload directly to Vercel Blob CDN using multipart client uploads.

## Access Control (Upload Public, View/Download Protected)
- **Without Login:** Visitors can only **upload** files. They cannot list, preview, download, or delete any files (`GET /api/files` and `DELETE /api/delete` return `401 Unauthorized`).
- **Admin Login:** Credentials are stored as **salted `scrypt` hashes** (zero plaintext password in source code). Change username or password anytime from **Settings → Account Credentials** after signing in (or override via Vercel Environment Variables `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `AUTH_SECRET`).
- **Settings & Theme:** Includes Light / Dark mode toggle (persisted per browser) and inline credential management.

## Included Endpoints
- `POST /api/login` — Authenticates admin against salted `scrypt` hash and sets an `HttpOnly` signed session cookie.
- `POST /api/logout` — Clears the admin session cookie.
- `POST /api/credentials` — *(Protected)* Verifies current credentials and stores new salted `scrypt` hashes in Vercel Blob (`_system/auth_config.json`) or local `.auth_config.json`.
- `GET /api/files` — *(Protected)* Lists all uploaded files under `wireless/`.
- `POST /api/upload` — *(Public)* Issues client-side multipart upload tokens for Vercel Blob.
- `DELETE /api/delete` — *(Protected)* Deletes a file by URL.
