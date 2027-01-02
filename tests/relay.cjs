// A relay for the tests: a small server that speaks what the app speaks with
// the relays through which it syncs (docs/rewrite/M10.md), so that no test
// ever talks to a real one. It is written from the documents and not from the
// app:
//   https://nips.nostr.com/1    the messages, and which event takes another's place
//   https://nips.nostr.com/42   signing in
//   https://www.rfc-editor.org/rfc/rfc6455    the line itself
//   https://bips.dev/340/       the signatures
// In particular it checks every id and every signature with arithmetic of its
// own, not with the library that the app signs with.
//
//   const relay = await startRelay({ signIn: true });
//   relay.address      "ws://127.0.0.1:4711"
//   relay.events       what it holds
//   relay.heard        every message that came, as text, whoever sent it
//   relay.lines        the lines that are open
//   relay.hangUp('maintenance')   ends all lines, with a reason
//   await relay.gone()            nobody can reach it any more, and it keeps what it holds
//   await relay.back()            it is there again, at the same address
//
// By itself it does what the relays' own software commonly does. What a test
// wants otherwise it says at the start or changes later:
//   signIn   reads and takes nothing before a line has said who it is
//   most     how many events it hands out for one question (500)
//   largest  how many characters an event's content may have (65,536)
//   takes    a function that is asked about each event and gives back what is said against it, or nothing
//   aMinute  how many events it takes within a minute, from everybody together (any number). Then it asks for a
//            pause, and whoever goes on a third time it turns away for an hour, as one of the big ones does.
//            relay.pass(ms) has its clock go on by so much.
//   callsAMinute  how many lines it opens within a minute (any number). To one more it answers 429 and opens none.
//
// startLines is the same without the relay: a server for lines, whose other
// end is the test's own.

const crypto = require('node:crypto');
const http = require('node:http');

// ————— the signatures (BIP-340) —————
// The curve is y² = x³ + 7 over the numbers below P. Its points are added N times until they are back where they began.
const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
const G = [0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798n, 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8n];

const mod = (a, m) => ((a % m) + m) % m;
function power(base, exponent, m) {
  let out = 1n;
  for (base = mod(base, m); exponent > 0n; exponent >>= 1n, base = base * base % m) if (exponent & 1n) out = out * base % m;
  return out;
}
// What a number is to be multiplied by to make 1 (Euclid's way, carried on).
function inverse(a, m) {
  let [rest, next, x, y] = [m, mod(a, m), 0n, 1n];
  while (next) { const q = rest / next; [rest, next, x, y] = [next, rest - q * next, y, x - q * y]; }
  return mod(x, m);
}
// Two points added. null is the point that changes nothing.
function add(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a[0] === b[0] && a[1] !== b[1]) return null;
  const slope = mod(a[0] === b[0] ? 3n * a[0] * a[0] * inverse(2n * a[1], P) : (b[1] - a[1]) * inverse(b[0] - a[0], P), P);
  const x = mod(slope * slope - a[0] - b[0], P);
  return [x, mod(slope * (a[0] - x) - a[1], P)];
}
function times(point, n) {
  let out = null;
  for (; n > 0n; n >>= 1n, point = add(point, point)) if (n & 1n) out = add(out, point);
  return out;
}
const number = bytes => BigInt('0x' + (bytes.toString('hex') || '0'));
const sha256 = (...pieces) => { const h = crypto.createHash('sha256'); for (const piece of pieces) h.update(piece); return h.digest(); };
const tagged = (tag, ...pieces) => { const name = sha256(tag); return sha256(name, name, ...pieces); };
const hex = (text, bytes) => (typeof text === 'string' && text.length === 2 * bytes && /^[0-9a-f]*$/.test(text) ? Buffer.from(text, 'hex') : null);

/** Whether `sig` (64 bytes) is the signature of `message` by the one whose public key is `key` (32 bytes), each as bytes. */
function signedBy(key, message, sig) {
  const x = number(key), r = number(sig.subarray(0, 32)), s = number(sig.subarray(32));
  if (x >= P || r >= P || s >= N) return false;
  const square = mod(x ** 3n + 7n, P), root = power(square, (P + 1n) / 4n, P);
  if (root * root % P !== square) return false;
  const point = [x, root & 1n ? P - root : root];
  const e = mod(number(tagged('BIP0340/challenge', sig.subarray(0, 32), key, message)), N);
  const back = add(times(G, s), times(point, mod(N - e, N)));
  return !!back && !(back[1] & 1n) && back[0] === r;
}

// ————— the line (RFC 6455) —————
/**
 * A server for lines. `serve(line)` is called for each that is opened and gives back what is done with it:
 * `text(message)` for each message that comes, and `closed()` once the line is over. Either can be left out.
 * `turnsDown()` is asked at each call: true, and no line is opened.
 */
async function startLines(serve, turnsDown = () => false) {
  const lines = new Set();
  let server;
  const listen = port => new Promise((done, failed) => {
    server = http.createServer((req, res) => { res.writeHead(426); res.end('this wants a line'); });
    server.on('upgrade', (req, socket) => {
      if (turnsDown()) { socket.end('HTTP/1.1 429 Too Many Requests\r\nRetry-After: 60\r\nContent-Length: 14\r\nConnection: close\r\n\r\ntoo many lines'); return; }
      const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      let does = {};
      const line = speak(socket, { text: message => { if (does.text) does.text(message); }, closed: () => { lines.delete(line); if (does.closed) does.closed(); } });
      lines.add(line);
      does = serve(line) || {};
    });
    server.on('error', failed);
    server.listen(port, '127.0.0.1', done);
  });
  await listen(0);
  const port = server.address().port;
  return {
    address: `ws://127.0.0.1:${port}`, lines,
    hangUp: (reason = '') => { for (const line of [...lines]) line.hangUp(reason); },
    gone: () => new Promise(done => {
      if (!server.listening) { done(); return; }
      server.close(done);
      for (const line of [...lines]) line.cut();
      server.closeAllConnections();
    }),
    back: () => listen(port),
  };
}

/** Takes the bytes of one line and calls `text` for each message, `closed` once it is over. */
function speak(socket, { text, closed }) {
  let waiting = Buffer.alloc(0), pieces = [], over = false;
  const frame = (kind, body) => {
    const head = body.length < 126 ? Buffer.from([0x80 | kind, body.length])
      : body.length < 65536 ? Buffer.from([0x80 | kind, 126, body.length >> 8, body.length & 255])
        : Buffer.concat([Buffer.from([0x80 | kind, 127, 0, 0, 0, 0]), Buffer.from([body.length >>> 24, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255])]);
    if (!socket.destroyed && socket.writable) socket.write(Buffer.concat([head, body]));
  };
  const end = () => { if (!over) { over = true; closed(); } };
  socket.on('data', piece => {
    waiting = Buffer.concat([waiting, piece]);
    for (;;) {
      if (waiting.length < 2) return;
      const kind = waiting[0] & 15, last = !!(waiting[0] & 128), short = waiting[1] & 127;
      if (!(waiting[1] & 128)) { socket.destroy(); return; }            // a browser hides every frame
      const at = short === 126 ? 4 : short === 127 ? 10 : 2;
      if (waiting.length < at + 4) return;
      const length = short === 126 ? waiting.readUInt16BE(2) : short === 127 ? Number(waiting.readBigUInt64BE(2)) : short;
      if (waiting.length < at + 4 + length) return;
      const mask = waiting.subarray(at, at + 4), body = Buffer.from(waiting.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < length; i++) body[i] ^= mask[i & 3];
      waiting = waiting.subarray(at + 4 + length);
      if (kind === 8) { frame(8, body.subarray(0, 2)); socket.end(); end(); return; }
      if (kind === 9) { frame(10, body); continue; }
      if (kind === 10) continue;
      pieces.push(body);
      if (last) { const whole = Buffer.concat(pieces).toString('utf8'); pieces = []; text(whole); }
    }
  });
  socket.on('error', () => {});
  socket.on('close', end);
  return {
    say: message => frame(1, Buffer.from(JSON.stringify(message))),
    raw: message => frame(1, Buffer.from(message)),
    bytes: message => frame(2, message),
    // 1000: all was well. The reason is told to the page.
    hangUp: reason => { frame(8, Buffer.concat([Buffer.from([3, 232]), Buffer.from(reason)])); socket.end(); },
    cut: () => socket.destroy(),
  };
}

// ————— the relay —————
const isEvent = e => !!e && typeof e === 'object' && !!hex(e.id, 32) && !!hex(e.pubkey, 32) && !!hex(e.sig, 64) && Number.isInteger(e.created_at) && Number.isInteger(e.kind)
  && Array.isArray(e.tags) && e.tags.every(tag => Array.isArray(tag) && tag.every(word => typeof word === 'string')) && typeof e.content === 'string';
/** What is wrong with an event, or null. */
function wrong(e) {
  if (!isEvent(e)) return 'invalid: this is no event';
  if (sha256(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])).toString('hex') !== e.id) return 'invalid: the id is not that of the event';
  if (!signedBy(hex(e.pubkey, 32), hex(e.id, 32), hex(e.sig, 64))) return 'invalid: the signature is not that of its author';
  return null;
}
const tagOf = (e, name) => (e.tags.find(tag => tag[0] === name) || [])[1];
/** Events of these kinds are kept once for each author and name: the newest, and of two of one second the one with the smaller id. */
const replaceable = e => e.kind >= 30000 && e.kind < 40000;
const placeOf = e => [e.kind, e.pubkey, tagOf(e, 'd') || ''].join(':');
const before = (a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const fits = (e, f) => (!f.ids || f.ids.includes(e.id)) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.kinds || f.kinds.includes(e.kind))
  && (f.since === undefined || e.created_at >= f.since) && (f.until === undefined || e.created_at <= f.until)
  && Object.entries(f).every(([key, among]) => key[0] !== '#' || e.tags.some(tag => tag[0] === key.slice(1) && among.includes(tag[1])));

async function startRelay({ signIn = false, most = 500, largest = 65_536, takes = () => null, aMinute = Infinity, callsAMinute = Infinity } = {}) {
  let ahead = 0, taken = [], tooMuch = [], away = 0, calls = [];
  function called() {
    const now = Date.now() + ahead;
    calls = calls.filter(t => now - t < 60_000);
    if (calls.length >= relay.callsAMinute) return true;
    calls.push(now);
    return false;
  }
  function inAHurry() {
    const now = Date.now() + ahead;
    if (now < away) return 'banned: too many rate-limit violations, try again later';
    taken = taken.filter(t => now - t < 60_000);
    tooMuch = tooMuch.filter(t => now - t < 600_000);
    if (taken.length < relay.aMinute) { taken.push(now); return null; }
    if (tooMuch.push(now) < 3) return 'rate-limited: you are noting too much';
    away = now + 3_600_000;
    return inAHurry();
  }
  function take(event) {
    const against = inAHurry() || wrong(event);
    if (against) return against;
    if (relay.events.some(e => e.id === event.id)) return { ok: true, why: 'duplicate: have this event' };
    if (event.content.length > relay.largest) return 'invalid: content is larger than ' + relay.largest;
    const said = relay.takes(event);
    if (said) return said;
    if (replaceable(event)) {
      const place = placeOf(event), there = relay.events.find(e => replaceable(e) && placeOf(e) === place);
      if (there && before(there, event) < 0) return 'replaced: have newer event';
      if (there) relay.events.splice(relay.events.indexOf(there), 1);
    }
    relay.events.push(event);
    return null;
  }

  const relay = await startLines(line => {
    const riddle = crypto.randomBytes(16).toString('hex');
    const known = new Set();                        // who has signed in on this line
    if (relay.signIn) line.say(['AUTH', riddle]);
    return {
      text: message => {
        relay.heard.push(message);
        let said;
        try { said = JSON.parse(message); } catch { said = null; }
        if (!Array.isArray(said)) { line.say(['NOTICE', 'this is no message']); return; }
        if (said[0] === 'EVENT') {
          const id = said[1] && String(said[1].id);
          if (relay.signIn && !known.has(said[1] && said[1].pubkey)) { line.say(['OK', id, false, 'auth-required: this relay takes events only from those it knows']); return; }
          const against = take(said[1]);
          line.say(against && against.ok ? ['OK', id, true, against.why] : ['OK', id, !against, against || '']);
        } else if (said[0] === 'REQ') {
          const [, name, ...filters] = said;
          if (relay.signIn && !filters.every(f => Array.isArray(f.authors) && f.authors.every(a => known.has(a)))) { line.say(['CLOSED', name, 'auth-required: this relay hands out events only to those it knows']); return; }
          const all = new Set();
          for (const f of filters) for (const e of relay.events.filter(e => fits(e, f)).sort(before).slice(0, Math.min(f.limit ?? relay.most, relay.most))) all.add(e);
          for (const e of [...all].sort(before)) line.say(['EVENT', name, e]);
          line.say(['EOSE', name]);
        } else if (said[0] === 'AUTH') {
          const e = said[1], against = wrong(e);
          const good = !against && e.kind === 22242 && tagOf(e, 'challenge') === riddle && tagOf(e, 'relay') === relay.address && Math.abs(Date.now() / 1000 - e.created_at) < 600;
          if (good) known.add(e.pubkey);
          line.say(['OK', String(e && e.id), good, good ? '' : 'invalid: ' + (against || 'that is not the answer')]);
        }
        // CLOSE needs no answer: nothing is sent to a question that was answered already.
      },
    };
  }, called);
  return Object.assign(relay, { events: [], heard: [], signIn, most, largest, takes, aMinute, callsAMinute, pass: ms => { ahead += ms; } });
}

module.exports = { startRelay, startLines, signedBy };
