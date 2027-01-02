// GitHub as far as the two apps ask it, for the tests of sync, and pages that
// may ask it. Nothing in here talks to GitHub.

const fs = require('node:fs');
const path = require('node:path');
const { REPO } = require('./support.cjs');

// The two addresses that sync asks, as the page's policy names them.
const GITHUB = ['https://api.github.com', 'https://gist.githubusercontent.com'];
// What GitHub lets a page of another address send (its documentation: network.spec.cjs).
const ALLOWED = 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With';
const FILE = 'exercises-sync.json';
// A token that nobody has. The stand-in takes this one and no other.
const TOKEN = 'ghp_notARealToken0123456789abcdefghijkl';

// One account with its gists (`gists.files`, each the text of its one file by
// the gist's name), at GitHub's real addresses. In `log` is what was asked,
// one line for each request. Playwright answers. In the test browser for
// WebKit it does so only for a page without a worker.
//   gists.gone   nobody answers for as long as this is true
//   gists.held   requests wait for this promise, where there is one
async function gitHubFor(context, gists, log) {
  const FILES = 'https://gist.githubusercontent.com/somebody/raw/', LONGEST = 1_000_000;
  const about = (id, whole) => ({ id, public: false, files: { [FILE]: { filename: FILE, raw_url: FILES + id, size: gists.files[id].length,
    ...(whole ? { truncated: gists.files[id].length > LONGEST, content: gists.files[id].slice(0, LONGEST) } : {}) } } });
  const reply = (route, status, body) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' },
    body: typeof body === 'string' ? body : JSON.stringify(body) });
  const written = request => JSON.parse(request.postData()).files[FILE].content;
  await context.route(FILES + '**', route => {
    const id = route.request().url().slice(FILES.length);
    log.push('GET the whole of ' + id);
    return reply(route, 200, gists.files[id]);
  });
  await context.route('https://api.github.com/**', async route => {
    const request = route.request(), method = request.method(), at = request.url().slice('https://api.github.com'.length), id = at.slice('/gists/'.length);
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': ALLOWED, 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE' } });
    log.push(`${method} ${at}`);
    if (gists.held) await gists.held;
    if (gists.gone) return route.abort('internetdisconnected');
    if (request.headers().authorization !== 'Bearer ' + TOKEN) return reply(route, 401, { message: 'Bad credentials' });
    if (at === '/gists?per_page=100' && method === 'GET') return reply(route, 200, Object.keys(gists.files).map(id => about(id, false)));
    if (at === '/gists' && method === 'POST') {
      const made = 'made' + (Object.keys(gists.files).length + 1);
      gists.files[made] = written(request);
      return reply(route, 201, about(made, true));
    }
    if (!(id in gists.files)) return reply(route, 404, { message: 'Not Found' });
    if (method === 'PATCH') gists.files[id] = written(request);
    return reply(route, 200, about(id, true));
  });
}

// A copy of shell/ whose page may ask these addresses and none of GitHub's
// besides. The page of a release is one of its files, so it is made that way
// and not changed by the server.
function shellThatMayAsk(tmp, ...addresses) {
  const dir = path.join(tmp, 'shell-' + (addresses.join(' ').replace(/\W+/g, '-') || 'alone')), page = path.join(dir, 'index.html');
  if (!fs.existsSync(dir)) {
    const html = fs.readFileSync(path.join(REPO, 'shell', 'index.html'), 'utf8'), named = ["connect-src 'self'", ...GITHUB].join(' ');
    if (html.split(named).length !== 2) throw new Error('the policy of shell/index.html does not say "' + named + '" once');
    fs.cpSync(path.join(REPO, 'shell'), dir, { recursive: true });
    fs.writeFileSync(page, html.replace(named, ["connect-src 'self'", ...addresses].join(' ')));
  }
  return dir;
}

module.exports = { GITHUB, ALLOWED, FILE, TOKEN, gitHubFor, shellThatMayAsk };
