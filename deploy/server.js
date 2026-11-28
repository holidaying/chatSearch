'use strict';
const http = require('http');
const fs   = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 88;
const HOST = '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css' : 'text/css; charset=utf-8',
  '.js'  : 'application/javascript; charset=utf-8',
  '.mjs' : 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg' : 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif' : 'image/gif',
  '.svg' : 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.txt' : 'text/plain; charset=utf-8',
  '.map' : 'application/json; charset=utf-8'
};

function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  res.end(body);
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, buf) => {
    if (err) return send(res, 404, '404 Not Found');
    send(res, 200, buf, MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  });
}

http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, '405 Method Not Allowed');
  }

  // 兼容「绝对形式请求行」(RFC 7230 §5.3.2)：GET http://host:port/path
  let urlPath = '/';
  try {
    const parsed = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    urlPath = decodeURIComponent(parsed.pathname);
  } catch (e) {
    return send(res, 400, 'Bad Request');
  }

  // 目录穿越防护
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(ROOT, safe);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    return send(res, 403, '403 Forbidden');
  }

  fs.stat(filePath, (err, st) => {
    if (!err && st.isDirectory()) {
      return serveFile(res, path.join(filePath, 'index.html'));
    }
    if (!err && st.isFile()) {
      return serveFile(res, filePath);
    }
    // SPA fallback：vue-router history 模式下所有未知路径回落到 index.html
    return serveFile(res, path.join(ROOT, 'index.html'));
  });
}).listen(PORT, HOST, () => {
  console.log('listening on http://' + HOST + ':' + PORT);
});
