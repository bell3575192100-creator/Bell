#!/usr/bin/env node
/**
 * TypeQwerty 轻量级本地静态服务器（零外部依赖）
 * - 同时监听 127.0.0.1 与 ::1 的 5173 端口，确保 macOS Safari 访问 localhost:5173 稳定秒连
 * - 支持 HTTP Range（兼容 Safari 音频流式请求）与 SPA 路由回退
 * - 动态读取 dist 目录内容，重新打包后刷新浏览器即可生效
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT || '5173', 10);

function resolveDistDir() {
  if (process.env.DIST_DIR) {
    return path.resolve(process.env.DIST_DIR);
  }
  const siblingDist = path.resolve(__dirname, 'dist');
  if (fs.existsSync(siblingDist)) {
    return siblingDist;
  }
  return path.resolve(__dirname, '../dist');
}

const DIST_DIR = resolveDistDir();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+xml; charset=utf-8',
};

function getCacheControl(relPath) {
  if (relPath === 'index.html' || relPath === '') {
    return 'no-cache, no-store, must-revalidate';
  }
  if (relPath.startsWith('assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
}

function sendError(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(message);
}

function serveFile(req, res, filePath, relPath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      sendError(res, 404, 'Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = getCacheControl(relPath);
    const totalSize = stat.size;
    const rangeHeader = req.headers.range;

    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
      let start = startStr ? Number.parseInt(startStr, 10) : 0;
      let end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;

      if (Number.isNaN(start)) start = 0;
      if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;

      if (start > end || start >= totalSize) {
        res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
        res.end();
        return;
      }

      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cacheControl,
      });

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': totalSize,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  });
}

function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Method Not Allowed');
    return;
  }

  let pathname = '/';
  try {
    const parsed = new URL(req.url || '/', `http://localhost:${PORT}`);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    sendError(res, 400, 'Bad Request');
    return;
  }

  if (pathname === '/__health') {
    const body = JSON.stringify({ ok: true, distDir: DIST_DIR, port: PORT });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  const normalizedRel = pathname.replace(/^\/+/, '');
  const candidatePath = path.resolve(DIST_DIR, normalizedRel || 'index.html');

  // 防止目录穿越
  if (candidatePath !== DIST_DIR && !candidatePath.startsWith(`${DIST_DIR}${path.sep}`)) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  fs.stat(candidatePath, (err, stat) => {
    if (!err && stat.isFile()) {
      serveFile(req, res, candidatePath, normalizedRel || 'index.html');
      return;
    }

    if (!err && stat.isDirectory()) {
      const indexInDir = path.join(candidatePath, 'index.html');
      if (fs.existsSync(indexInDir)) {
        serveFile(req, res, indexInDir, path.posix.join(normalizedRel, 'index.html'));
        return;
      }
    }

    // 静态资源路径不存在时直接返回 404，避免把 HTML 当成音频或 JSON
    const hasExtension = path.extname(pathname) !== '';
    if (
      hasExtension ||
      normalizedRel.startsWith('assets/') ||
      normalizedRel.startsWith('dict/') ||
      normalizedRel.startsWith('sounds/')
    ) {
      sendError(res, 404, 'Not Found');
      return;
    }

    // SPA 路由回退到 index.html
    const fallbackIndex = path.join(DIST_DIR, 'index.html');
    serveFile(req, res, fallbackIndex, 'index.html');
  });
}

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error(`[TypeQwerty] 未找到构建产物: ${path.join(DIST_DIR, 'index.html')}`);
  console.error('[TypeQwerty] 请先运行 npm run build 生成 dist 目录。');
  process.exit(1);
}

const servers = [];

function startListener(host, optional = false) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handleRequest);
    server.on('error', (err) => {
      if (optional && (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT')) {
        resolve(null);
        return;
      }
      reject(err);
    });
    server.listen(PORT, host, () => {
      servers.push(server);
      resolve(server);
    });
  });
}

Promise.all([startListener('127.0.0.1', false), startListener('::1', true)])
  .then(() => {
    console.log(`[TypeQwerty] 本地常驻服务已启动: http://localhost:${PORT}/ (目录: ${DIST_DIR})`);
  })
  .catch((err) => {
    console.error(`[TypeQwerty] 启动失败:`, err.message);
    process.exit(1);
  });

function shutdown() {
  for (const s of servers) {
    try {
      s.close();
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
