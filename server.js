import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import extractHandler from './api/extract.js';

const PORT = Number(process.env.PORT || 3001);
const DIST_DIR = path.resolve('dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png'
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function handleExtract(req, res) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) {
      return sendJson(res, 413, { mode: 'fallback', message: 'Payload too large; using local fallback.' });
    }
  }

  try {
    const response = {
      setHeader() {},
      status(code) { this.code = code; return this; },
      json(payload) { sendJson(res, this.code || 200, payload); return this; }
    };
    await extractHandler({ method: req.method, headers: req.headers, body: JSON.parse(body) }, response);
  } catch {
    return sendJson(res, 200, {
      mode: 'fallback',
      message: 'Cloud AI extraction failed; using transparent local browser fallback.'
    });
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/extract') {
    return handleExtract(req, res);
  }

  const reqPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const filePath = path.resolve(DIST_DIR, `.${reqPath}`);
  const relativePath = path.relative(DIST_DIR, filePath);
  const isInsideDist = relativePath !== '..' && !relativePath.startsWith(`..${path.sep}`) && !path.isAbsolute(relativePath);
  if (isInsideDist && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Local contract review server listening on http://127.0.0.1:${PORT}`);
});
