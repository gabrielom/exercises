// Can two devices of one person reach each other with no relay in between?
// The spike of milestone 10: two pages, each in a browser window of its own,
// are connected over WebRTC, the only way that browsers have for it. Not a
// test: it prints what happened and judges nothing. What follows from it is in
// docs/rewrite/M10.md, "A direct connection".
//
//   node tests/direct.cjs             20 connections, then what a device that goes away does to one
//   node tests/direct.cjs 5 quick     5 connections, and nothing else
//
// The two pages are on one machine, so nothing here says how often two devices
// in two networks find a way to each other. What each has to know of the other
// is carried across by this script. On two devices that is the part of a relay.
//
// It needs no server but its own, and Chromium.

const http = require('node:http');
const { chromium } = require('playwright');

const [rounds = '20', quick = ''] = process.argv.slice(2);
if (!(Number(rounds) > 0) || !['', 'quick'].includes(quick)) {
  console.error('usage: node tests/direct.cjs [connections] [quick]');
  process.exit(2);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const middle = list => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

// The policy of v2's page, with not one address in it that may be asked.
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'none'; object-src 'none'; base-uri 'self'";

// One end of it, in the page. The ways to it are looked for before anything is
// told to the other end, so that one message there and one back are enough. A
// browser says when it has found them all, or it goes on looking for as long as
// the page is open. So half a second without another one is the end of it.
const PAGE = `<!doctype html><meta charset="utf-8"><title>One end</title><script>
  const known = () => new Promise(done => {
    const all = () => { done({ type: peer.localDescription.type, sdp: peer.localDescription.sdp }); };
    let waiting = setTimeout(all, 500);
    peer.onicecandidate = e => { clearTimeout(waiting); waiting = setTimeout(all, e.candidate ? 500 : 0); };
  });
  let peer, channel, came = 0, states = [];
  const begin = () => {
    peer?.close();
    const mine = peer = new RTCPeerConnection({ iceServers: [] }), seen = states = [];
    peer.oniceconnectionstatechange = () => { seen.push([mine.iceConnectionState, Date.now()]); };
    channel = peer.createDataChannel('exercises', { negotiated: true, id: 1 });
    channel.binaryType = 'arraybuffer';
    globalThis.open = new Promise(done => { channel.onopen = () => { done(Date.now()); }; });
    channel.onclose = () => { seen.push(['closed', Date.now()]); };
    came = 0;
    channel.onmessage = e => { came += e.data.byteLength; if (globalThis.all && came >= all) { done(Date.now()); } };
  };
  const offer = async () => { begin(); await peer.setLocalDescription(); return known(); };
  const answer = async theirs => { begin(); await peer.setRemoteDescription(theirs); await peer.setLocalDescription(); return known(); };
  const take = theirs => peer.setRemoteDescription(theirs);
  const expect = bytes => { globalThis.all = bytes; came = 0; globalThis.arrived = new Promise(d => { globalThis.done = d; }); };
  const send = async bytes => {
    const piece = new Uint8Array(16384);
    for (let sent = 0; sent < bytes; sent += piece.length) {
      if (channel.bufferedAmount > 1 << 20) await new Promise(done => { channel.bufferedAmountLowThreshold = 1 << 18; channel.onbufferedamountlow = done; });
      channel.send(sent + piece.length > bytes ? piece.subarray(0, bytes - sent) : piece);
    }
  };
</script>`;

(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('content-security-policy', POLICY);
    res.end(PAGE);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const address = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const window = async () => { const page = await (await browser.newContext()).newPage(); await page.goto(address); return page; };
  const [one, two, three, four] = await Promise.all([window(), window(), window(), window()]);

  // Brings two of them together, and says what it took.
  const connect = async (one, two) => {
    const began = Date.now();
    const theirs = await one.evaluate(() => offer());
    const back = await two.evaluate(theirs => answer(theirs), theirs);
    await one.evaluate(back => take(back), back);
    const open = await Promise.race([Promise.all([one, two].map(page => page.evaluate(() => globalThis.open))), sleep(15_000).then(() => null)]);
    return { took: open && Math.max(...open) - began, said: [theirs, back] };
  };

  const took = [];
  let said;
  for (let i = 0; i < Number(rounds); i++) {
    const now = await connect(one, two);
    said = now.said;
    took.push(now.took);
  }
  const open = took.filter(ms => ms !== null);
  console.log(`${open.length} of ${took.length} connections were open${open.length ? `, half of them within ${middle(open)} ms, the slowest after ${Math.max(...open)} ms` : ''}`);
  for (const { type, sdp } of said) {
    const ways = [...sdp.matchAll(/^a=candidate:\S+ \d+ (\S+) \d+ (\S+) \d+ typ (\S+)/gm)].map(([, by, where, kind]) => `${kind} ${by} ${where.endsWith('.local') ? 'a name in place of the address' : 'the address itself'}`);
    console.log(`  the ${type}: ${sdp.length} characters, ways to it: ${ways.join(', ') || 'none'}`);
  }
  if (quick || !open.length) { await browser.close(); process.exit(); }

  for (const bytes of [12_000, 100_000, 1_000_000]) {
    await connect(one, two);
    await two.evaluate(bytes => { expect(bytes); }, bytes);
    const began = Date.now();
    await one.evaluate(bytes => send(bytes), bytes);
    console.log(`${bytes.toLocaleString('en')} bytes were across after ${await two.evaluate(() => arrived) - began} ms`);
  }

  // The other end goes away. What does this one hear of it?
  const watch = async (what, one, two, away) => {
    await connect(one, two);
    const began = Date.now();
    await away();
    await sleep(40_000);
    const heard = (await one.evaluate(() => states)).filter(([, at]) => at >= began).map(([state, at]) => `${state} after ${((at - began) / 1000).toFixed(1)} s`);
    console.log(`${what}: ${heard.join(', ') || 'nothing within 40 s'}`);
  };
  const session = await two.context().newCDPSession(two);
  await Promise.all([
    watch('the other page stands still', one, two, () => session.send('Page.setWebLifecycleState', { state: 'frozen' })),
    watch('the other window is closed', three, four, () => four.close()),
  ]);
  await browser.close();
  process.exit();
})();
