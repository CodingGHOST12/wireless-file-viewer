import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const AUTH_FILE = path.join(ROOT_DIR, '.auth_config.json');
const PORT = Number(process.env.PORT || 3005);
const COOKIE_NAME = 'wfv_session';

// Built-in salted scrypt hashes (no plaintext credentials stored in source code)
const DEFAULT_AUTH = {
  userSalt: 'bdd444d075a4068eb9d6d7a5c4185d4a',
  userHash: 'a45bd9cf87b1d3eca570ed9e3fcc1e230fd36333e30fc3115535260a0e23f5dd0a92bb89636ece42f4ab08759f9b098aca75ad10cea5c594bbeb030ecff9c3c8',
  passSalt: '0b9f169aa7f4b42ba06cb8bd0f1997de',
  passHash: '4cb50b24775ed8c1067bf81057fe14b4abd393f6d95ca6debb244e7f8220f80e05f4427ffbb1ca309639a9fbe89d4c915cfc26c1d434baa33399f9c6869514c9',
};

const SECRET =
  process.env.AUTH_SECRET ||
  crypto.createHash('sha256').update(`wfv:${DEFAULT_AUTH.passHash}:session-v2`).digest('hex');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

function hashField(value) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(value, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyField(value, salt, expectedHex) {
  try {
    const derived = crypto.scryptSync(String(value || ''), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function loadAuth() {
  try {
    if (fs.existsSync(AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      if (parsed.userSalt && parsed.userHash && parsed.passSalt && parsed.passHash) return parsed;
    }
  } catch {}
  return DEFAULT_AUTH;
}

function checkCreds(u, p) {
  const active = loadAuth();
  return verifyField(u, active.userSalt, active.userHash) && verifyField(p, active.passSalt, active.passHash);
}

function createToken(username) {
  const exp = Date.now() + 86400000;
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function isAuthed(req) {
  const hdr = req.headers.cookie || '';
  const part = hdr.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE_NAME}=`));
  if (!part) return false;
  const token = decodeURIComponent(part.slice(COOKIE_NAME.length + 1));
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Boolean(data.u) && Date.now() < data.exp;
  } catch {
    return false;
  }
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/login' && req.method === 'POST') {
    const body = await readJson(req);
    if (checkCreds(body.username, body.password)) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(createToken(String(body.username)))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`,
      });
      res.end(JSON.stringify({ ok: true, username: String(body.username) }));
    } else {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid username or password.' }));
    }
    return;
  }

  if (urlPath === '/api/logout' && req.method === 'POST') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (urlPath === '/api/credentials' && req.method === 'POST') {
    if (!isAuthed(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Admin login required.' }));
      return;
    }
    const { currentUsername, currentPassword, newUsername, newPassword } = await readJson(req);
    if (!currentUsername || !currentPassword || !newUsername || !newPassword) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'All fields are required.' }));
      return;
    }
    if (String(newUsername).trim().length < 3 || String(newPassword).length < 6) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Username must be >= 3 chars and password >= 6 chars.' }));
      return;
    }
    if (!checkCreds(currentUsername, currentPassword)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Current username or password is incorrect.' }));
      return;
    }
    const u = hashField(String(newUsername).trim());
    const p = hashField(String(newPassword));
    const rec = { userSalt: u.salt, userHash: u.hash, passSalt: p.salt, passHash: p.hash, updatedAt: new Date().toISOString() };
    fs.writeFileSync(AUTH_FILE, JSON.stringify(rec, null, 2), 'utf8');
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(createToken(String(newUsername).trim()))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`,
    });
    res.end(JSON.stringify({ ok: true, username: String(newUsername).trim() }));
    return;
  }

  if (urlPath === '/api/files') {
    if (!isAuthed(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'Admin login required to view or download files.' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      configured: false,
      files: [],
      message: 'Signed in! Local preview mode — connect Vercel Blob Storage online to store & download files.',
    }));
    return;
  }

  if (urlPath === '/api/delete') {
    if (!isAuthed(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Admin login required to delete files.' }));
      return;
    }
  }

  if (urlPath === '/api/upload' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      blobConfigured: false,
      localPreview: true,
      hint: 'Running local preview server. Deploy on Vercel with a connected Blob Store to enable cloud uploads.',
    }));
    return;
  }

  if (urlPath.startsWith('/api/')) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Local preview server: cloud upload/delete runs on your Vercel deployment.' }));
    return;
  }

  const safePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Wireless File Viewer running at http://127.0.0.1:${PORT}`);
});
