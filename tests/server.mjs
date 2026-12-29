// Static server for local tests. It serves a folder at /exercises/ the way
// GitHub Pages does: same path, "cache-control: max-age=600", an ETag, gzip
// for text and WebAssembly, and leave for every other site to read it.
//
//   node tests/server.mjs [folder] [port]        default: this repository, 8765. Port 0: one that is free
//
// Tests steer it through a few addresses outside /exercises/:
//   /__root?to=<folder>    serve another folder (an older checkout, say)
//   /__v2?to=<folder>      serve /exercises/v2/ from this folder instead ("" to stop)
//   /__dead?on=1           cut every open connection, and each new one once its request has
//                          arrived, as if the network were gone (logged with status 0)
//   /__mute?on=1           take each request and never answer it, as when a host's packets are dropped
//                          on the way (logged with status 0). Off again, those are cut
//   /__closed?on=1         let no other site read what is handed out
//   /__slow?ms=<n>         spread each response body over n milliseconds, in twenty pieces. With
//                          &path=<end> only those of files whose path ends this way
//   /__tamper?path=<end>   flip one byte in files whose path ends this way ("" to stop)
//   /__drop?path=<end>     send half of such files and then cut the connection ("" to stop)
//   /__refuse?path=<end>   answer requests for such files with 503 and nothing else ("" to stop)
//   /__untyped?on=1        say of the newer kinds of file (.mjs, .wasm, .webmanifest, .webp, .otf) that
//                          they are rows of bytes, as a host does that has never heard of them, and
//                          forbid the browser to guess
//   /__connect?to=<list>   name these addresses, beside its own, in what a page's policy lets it ask
//                          ("connect-src"). Not in v2/, whose page has to be the one its release lists ("" to stop)
//   /__log                 the requests since the last call, as JSON
//   /__recent              the last 400 requests and steerings with their times, and the time now
//
// No dependencies.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
let root = path.resolve(process.argv[2] || path.join(here, '..'));
let v2root = '';
const port = Number(process.argv[3] || 8765);
let dead = false, mute = false, talks = [], closed = false, slow = 0, slowed = '', tamper = '', drop = '', refuse = '', connect = '', untyped = false;
const log = [];
// For a test that failed: what arrived last and when, whoever has read the log since.
const recent = [];
const seen = entry => { recent.push({ ...entry, at: Date.now() }); if (recent.length > 400) recent.shift(); return entry; };

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
};
const NEWER = new Set(['.mjs', '.wasm', '.webmanifest', '.webp', '.otf']);
const GZIP = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.wasm', '.svg', '.map', '.txt', '.otf', '.ttf']);
const gz = new Map();

function send(res, body, over) {
  if (!over) { res.end(body); return; }
  const parts = 20, step = Math.ceil(body.length / parts);
  let i = 0;
  const next = () => {
    if (res.destroyed) return;
    res.write(body.subarray(i, i + step));
    i += step;
    if (i >= body.length) res.end(); else setTimeout(next, over / parts);
  };
  next();
}

// The connections that are open, so that playing dead can cut them. The ones
// a test steers the server through are left alone.
const sockets = new Set();
const waiting = [];                                 // and those that get no answer while the server is mute

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const q = name => u.searchParams.get(name) || '';
  if (u.pathname.startsWith('/__')) req.socket.steering = true;
  if (u.pathname === '/__recent') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ now: Date.now(), dead, recent })); return; }
  if (u.pathname.startsWith('/__') && u.pathname !== '/__log') seen({ path: u.pathname + u.search, method: req.method, status: 'steered' });
  if (u.pathname === '/__root') { root = path.resolve(q('to')); gz.clear(); res.end(root); return; }
  if (u.pathname === '/__v2') { v2root = q('to') ? path.resolve(q('to')) : ''; gz.clear(); res.end(v2root); return; }
  if (u.pathname === '/__dead') {
    dead = q('on') === '1';
    // A network that goes away takes the open connections with it. Left open,
    // a browser sends its next request down one of them, gets no answer, and
    // asks again on the next one: a server that hangs up, which is something
    // else. (It is also what makes the network library of the test browser
    // for WebKit finish a request twice and lose its footing: see
    // docs/rewrite/M2.md, "WebKit, as its test browser showed it".)
    if (dead) for (const socket of sockets) if (!socket.steering) socket.destroy();
    res.end(String(dead));
    return;
  }
  if (u.pathname === '/__mute') {
    mute = q('on') === '1';
    talks = q('but').split(',').filter(Boolean);      // for one experiment: these are answered all the same
    if (!mute) for (const socket of waiting.splice(0)) socket.destroy();
    res.end(String(mute));
    return;
  }
  if (u.pathname === '/__closed') { closed = q('on') === '1'; res.end(String(closed)); return; }
  if (u.pathname === '/__slow') { slow = Number(q('ms')) || 0; slowed = q('path'); res.end(String(slow)); return; }
  if (u.pathname === '/__tamper') { tamper = q('path'); gz.clear(); res.end(tamper); return; }
  if (u.pathname === '/__drop') { drop = q('path'); res.end(drop); return; }
  if (u.pathname === '/__refuse') { refuse = q('path'); res.end(refuse); return; }
  if (u.pathname === '/__untyped') { untyped = q('on') === '1'; res.end(String(untyped)); return; }
  if (u.pathname === '/__connect') { connect = q('to'); res.end(connect); return; }
  if (u.pathname === '/__log') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(log.splice(0))); return; }
  if (dead) { log.push(seen({ path: u.pathname + u.search, method: req.method, status: 0 })); req.socket.destroy(); return; }
  if (mute && !talks.some(end => u.pathname.endsWith(end))) { log.push(seen({ path: u.pathname + u.search, method: req.method, status: 0 })); waiting.push(req.socket); return; }
  if (!closed) res.setHeader('access-control-allow-origin', '*');
  if (refuse && u.pathname.endsWith(refuse)) {
    // An answer, and the connection stays as it is. To cut it for this one
    // file would be to cut a connection that the browser has kept, which is
    // what "dead" takes care not to do: see there.
    log.push(seen({ path: u.pathname + u.search, method: req.method, status: 503 }));
    res.statusCode = 503;
    res.setHeader('cache-control', 'no-store');
    res.end('refused');
    return;
  }
  if (!u.pathname.startsWith('/exercises/')) { res.statusCode = 404; res.end('not found'); return; }

  const rel = decodeURIComponent(u.pathname.slice('/exercises/'.length));
  const base = v2root && (rel === 'v2' || rel.startsWith('v2/')) ? v2root : root;
  let file = path.join(base, base === v2root ? rel.slice(3) : rel);
  if (!file.startsWith(base)) { res.statusCode = 403; res.end(); return; }
  try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch { /* 404 below */ }
  fs.readFile(file, (err, buf) => {
    log.push(seen({ path: u.pathname + u.search, method: req.method, status: err ? 404 : 200 }));
    if (err) { res.statusCode = 404; res.setHeader('content-type', 'text/html'); res.end('<h1>404</h1>'); return; }
    if (tamper && u.pathname.endsWith(tamper)) { buf = Buffer.from(buf); buf[buf.length >> 1] ^= 1; }
    const ext = path.extname(file);
    res.setHeader('content-type', (untyped && NEWER.has(ext) ? '' : TYPES[ext]) || 'application/octet-stream');
    if (untyped) res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('cache-control', 'max-age=600');
    if (connect && ext === '.html' && base === root) {
      buf = Buffer.from(buf.toString('utf8').replace("connect-src 'self'", "connect-src 'self' " + connect));
      res.setHeader('cache-control', 'no-store');
    }
    res.setHeader('etag', '"' + buf.length + '-' + fs.statSync(file).mtimeMs + (tamper ? '-t' : '') + '"');
    let body = buf;
    if (GZIP.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      // Kept by what the file holds, not by how long it is: a file changed in place to the same
      // length would otherwise go out as it was before, to every browser, for as long as this runs.
      let z = gz.get(file);
      if (!z || !z.raw.equals(buf)) { z = { raw: buf, body: zlib.gzipSync(buf, { level: 6 }) }; gz.set(file, z); }
      res.setHeader('content-encoding', 'gzip');
      res.setHeader('vary', 'Accept-Encoding');
      body = z.body;
    }
    res.setHeader('content-length', body.length);
    if (req.method === 'HEAD') { res.end(); return; }
    if (drop && u.pathname.endsWith(drop)) {
      // A connection that is lost half way through a file.
      res.write(body.subarray(0, body.length >> 1), () => req.socket.destroy());
      return;
    }
    send(res, body, u.pathname.endsWith(slowed) ? slow : 0);
  });
});
server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
// Node hangs up on a connection that has been quiet for five seconds. A browser
// that asks again at that very moment gets no answer either, so the quiet ones
// are kept for as long as a test can last.
server.keepAliveTimeout = 10 * 60 * 1000;
server.listen(port, '127.0.0.1', () => console.log('serving ' + root + ' at http://localhost:' + server.address().port + '/exercises/'));
