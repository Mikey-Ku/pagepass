import http from 'node:http';
import net from 'node:net';
import { Transform } from 'node:stream';

export const PREFIX = '/__pagepass';
const TAG = `<script src="${PREFIX}/client.js" defer></script>`;

/**
 * Appends the review script after the end of the document. It must not go inside <head>: React
 * hydrates the whole document and would try to match an unexpected <script> there against its own.
 * Passing chunks straight through also keeps streamed rendering streaming.
 */
export function injector() {
  return new Transform({
    transform(chunk, _enc, cb) { cb(null, chunk); },
    flush(cb) { cb(null, TAG); },
  });
}

/**
 * Forwards everything to the dev server. To the app, requests look like they came straight from the
 * browser at its own address (Host, Origin and Referer are rewritten), so its origin checks keep
 * working. Response security headers are passed through untouched.
 */
export function createProxy(target: URL, self: () => string) {
  const rewriteReq = (h: http.IncomingHttpHeaders) => {
    const out: http.OutgoingHttpHeaders = { ...h, host: target.host };
    if (typeof h.origin === 'string') out.origin = h.origin.replace(self(), target.origin);
    if (typeof h.referer === 'string') out.referer = h.referer.replace(self(), target.origin);
    return out;
  };

  const web = (req: http.IncomingMessage, res: http.ServerResponse) => {
    const headers = rewriteReq(req.headers);
    const wantsHtml = (req.headers.accept ?? '').includes('text/html');
    if (wantsHtml) headers['accept-encoding'] = 'identity'; // HTML must arrive uncompressed to be injected
    const up = http.request({ hostname: target.hostname, port: target.port || 80, path: req.url, method: req.method, headers }, (ur) => {
      const h = { ...ur.headers };
      if (typeof h.location === 'string') h.location = h.location.replace(target.origin, self());
      const isHtml = wantsHtml && (h['content-type'] ?? '').includes('text/html') && !h['content-encoding'];
      if (isHtml) {
        delete h['content-length'];
        res.writeHead(ur.statusCode ?? 502, h);
        ur.pipe(injector()).pipe(res);
      } else {
        res.writeHead(ur.statusCode ?? 502, h);
        ur.pipe(res);
      }
    });
    up.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>pagepass</title><body style="font:15px system-ui;padding:40px;max-width:520px">
        <h2>Your app is not running at ${target.origin}</h2>
        <p>Start its dev server, then reload this page. If it runs on another port, restart with <code>pagepass --url http://localhost:PORT</code>.</p></body>`);
    });
    req.pipe(up);
  };

  /** WebSocket passthrough, needed for hot reload. */
  const upgrade = (req: http.IncomingMessage, socket: net.Socket, head: Buffer) => {
    const up = net.connect(Number(target.port) || 80, target.hostname, () => {
      const h = rewriteReq(req.headers);
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (const [k, v] of Object.entries(h)) for (const one of Array.isArray(v) ? v : [v]) if (one !== undefined) lines.push(`${k}: ${one}`);
      up.write(lines.join('\r\n') + '\r\n\r\n');
      if (head.length) up.write(head);
      up.pipe(socket); socket.pipe(up);
    });
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
  };

  return { web, upgrade };
}
