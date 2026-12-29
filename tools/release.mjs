// Puts a release together: what somebody needs to run the app from any other
// host, or from none, to see that it is the real one, and to go on with it.
//
//   node tools/release.mjs [--out <folder>] [--unsigned]        from this checkout, into release/
//
// What comes out, named after the build of v2 that is in it:
//
//   exercises-<version>-<build>.zip      the whole site, both versions of the app, as a folder that
//                                        runs wherever something hands out its files
//   exercises-<version>-<build>.car      the same folder as one IPFS file, under the folder's own address
//   exercises-<version>-<build>.bundle   the source with its history, for "git clone"
//   SHA256SUMS                           their hashes, for "sha256sum -c"
//   NOTES.md                             what this release is, for the page it is published on
//
// The site is taken as it is committed. Nothing is built here: v2/ has to be
// the build that its release.json describes, to the byte, or there is no
// release. The zip and the CAR file follow from the site's files alone, so the
// same site gives the same two files on every machine. That is why the zip is
// not compressed: two compressors need not agree.
//
// A build that names keys (shell/elsewhere.js) has to be signed with one of
// them, or an app that is installed will not take it from another address. The
// signature is v2/release.json.sig, committed beside what it is for, and it is
// checked here as that app would check it. --unsigned does without one, for
// trying things out: nothing does without a wrong one.
//
// No dependencies: Node's own modules, and git for the source.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { filesIn, pack } from './cid.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// For whoever has the folder and nothing else. It says nothing of which build
// this is: v2/release.json does.
const README = `Exercises

This folder is the whole app: the classic version, and v2 in the folder "v2".
While it runs it needs nothing from anywhere else, only something that hands
its files to a browser.

On a computer, with no internet
  Open a terminal in this folder and type
      python3 -m http.server 8000
  (on Windows: py -m http.server 8000). Then open http://localhost:8000 in a
  browser. Once it has been opened it also starts without that server.

On a phone or a tablet
  Its address has to begin with https there, so the folder goes on a web host.
  Any host for plain files does, in any folder of it. Open the address on the
  phone, then the share menu, then "Add to Home Screen".

What you log stays in that browser, under the address you opened. Another
address starts empty. History, Settings, Export writes a file that Import
reads at the other address.

A newer release takes the place of this one: the new files at the same
address. The app finds them by itself.

The app is free to use, to change and to pass on. LICENSE says so, and
THIRD-PARTY.txt has the names and the licences of what v2 is built with.
`;

/**
 * The files of the site, as [path, bytes], in the order of their names: what
 * the two apps ask their host for, and nothing else of the repository.
 */
export function site(root = ROOT) {
  const files = new Map();
  const add = name => files.set(name, fs.readFileSync(path.join(root, name)));

  // The classic app has a list of everything it needs with no network, in its worker.
  add('sw.js');
  const list = files.get('sw.js').toString().match(/const SHELL = \[([\s\S]*?)\];/);
  if (!list) throw new Error('sw.js no longer has the list of the classic app\'s files (SHELL)');
  for (const [, name] of list[1].matchAll(/"([^"]+)"/g)) if (name !== './') add(name);

  // v2 is what its release.json lists. That list and the worker are two files it cannot hold, and
  // the signature under the list is the third, if there is one (signer, below).
  add('v2/sw.js');
  add('v2/release.json');
  if (fs.existsSync(path.join(root, 'v2/release.json.sig'))) add('v2/release.json.sig');
  const release = JSON.parse(files.get('v2/release.json'));
  const groups = [{ files: release.files }, { files: release.optional }, release.figures, release.thumbs];
  for (const { base = '', files: listed } of groups) {
    for (const [name, { size, sha256: hash }] of Object.entries(listed)) {
      const at = path.posix.join('v2', base, name);
      add(at);
      if (files.get(at).length !== size || sha256(files.get(at)) !== hash) throw new Error(`${at} is not the file that v2/release.json lists`);
    }
  }
  const unlisted = filesIn(path.join(root, 'v2')).map(([name]) => 'v2/' + name).filter(name => !files.has(name));
  if (unlisted.length) throw new Error(`v2/release.json does not list ${unlisted.join(', ')}`);

  // What allows anybody to pass the two apps on. v2 is built with the work of others, whose terms
  // have to go with it. Most of them came with the code that draws, so the file names the one it is for.
  add('LICENSE');
  add('THIRD-PARTY.txt');
  const drawing = Object.keys(release.files).find(name => /^app\/skiko\..*\.wasm$/.test(name));
  if (!files.get('THIRD-PARTY.txt').includes(drawing)) throw new Error(`THIRD-PARTY.txt was not written for ${drawing}: see what that one is built with, and name it there`);
  files.set('README.txt', Buffer.from(README));
  return [...files].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

/**
 * The keys that the build names, and the one of them that has signed it, if it
 * is signed: a line each, as in shell/elsewhere.js. It is asked with the code
 * that is in the build. A signature that is not right is an error.
 */
export async function signer(files) {
  const all = new Map(files), list = all.get('v2/release.json'), signature = all.get('v2/release.json.sig');
  const code = all.get('v2/' + (JSON.parse(list).names || {})['elsewhere.js']);
  const { SIGNERS: keys, signedBy } = code ? await import('data:text/javascript;base64,' + code.toString('base64')) : { SIGNERS: [] };
  if (!signature) return { keys, by: null };
  if (!keys.length) throw new Error('v2/release.json.sig is there, and this build names no key to check it with');
  return { keys, by: await signedBy(list, String(signature)).catch(e => { throw new Error(`v2/release.json.sig: ${e.message}`); }) };
}

/** Files as a zip that unpacks into one folder. `seconds` is the time that all of them are given, since 1970. */
export function zip(files, folder, seconds) {
  const at = new Date(seconds * 1000);
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  // Numbers, lowest byte first: each as [how many bytes, number].
  const numbers = (...all) => Buffer.concat(all.map(([bytes, n]) => { const out = Buffer.alloc(bytes); out.writeUIntLE(n, 0, bytes); return out; }));

  const parts = [], index = [];
  let length = 0;
  for (const [file, content] of files) {
    const name = Buffer.from(`${folder}/${file}`);
    // What is said of a file in front of it and again in the index: version 2.0 of the format,
    // a name in UTF-8, not compressed, when, the checksum, the size packed and unpacked.
    const about = numbers([2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(content)], [4, content.length], [4, content.length], [2, name.length], [2, 0]);
    // And in the index alone: written as Unix does (3), no remark, the first disk, no kind, an ordinary file for all to read, where it is.
    index.push(Buffer.from('PK\x01\x02'), numbers([2, (3 << 8) | 20]), about, numbers([2, 0], [2, 0], [2, 0], [4, 0o100644 * 65536], [4, length]), name);
    const part = Buffer.concat([Buffer.from('PK\x03\x04'), about, name, content]);
    parts.push(part);
    length += part.length;
  }
  const end = Buffer.concat(index);
  return Buffer.concat([...parts, end, Buffer.from('PK\x05\x06'), numbers([2, 0], [2, 0], [2, files.length], [2, files.length], [4, end.length], [4, length], [2, 0])]);
}

// ————— by hand, and in the "release" workflow —————

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function main(args) {
  const rest = args.filter(arg => arg !== '--unsigned');
  if (rest.length && (rest.length !== 2 || rest[0] !== '--out')) throw new Error('node tools/release.mjs [--out <folder>] [--unsigned]');
  const out = path.resolve(rest[1] || path.join(ROOT, 'release'));

  const files = site();
  const { keys, by } = await signer(files);
  if (keys.length && !by && rest.length === args.length) throw new Error('v2/release.json is not signed, and this build names keys: ssh-keygen -Y sign -f <the key> -n exercises-release v2/release.json');
  const release = JSON.parse(new Map(files).get('v2/release.json'));
  const classic = String(new Map(files).get('js/app.js')).match(/const RELEASE = '([^']+)'/)[1];
  const name = `exercises-${release.version}-${release.id}`;
  const commit = git('rev-parse', 'HEAD');
  const changed = git('status', '--porcelain');
  if (changed) throw new Error(`there are changes that are not committed, and a release is what a commit holds:\n${changed}`);
  if (git('rev-parse', '--is-shallow-repository') === 'true') throw new Error('this checkout has only a part of the history: git fetch --unshallow');

  fs.mkdirSync(out, { recursive: true });
  const made = [];
  const wrote = (file, content) => { if (content) fs.writeFileSync(path.join(out, file), content); made.push(file); };
  const { cid, car } = pack(files);
  wrote(name + '.zip', zip(files, name, release.seq));
  wrote(name + '.car', car);
  git('bundle', 'create', path.join(out, name + '.bundle'), 'HEAD');
  wrote(name + '.bundle');

  const size = file => (fs.statSync(path.join(out, file)).size / 1e6).toFixed(1) + ' MB';
  fs.writeFileSync(path.join(out, 'SHA256SUMS'), made.map(file => `${sha256(fs.readFileSync(path.join(out, file)))}  ${file}\n`).join(''));
  fs.writeFileSync(path.join(out, 'NOTES.md'), `Both versions of the app: classic ${classic}, and v2 ${release.version}, build \`${release.id}\`. From commit ${commit}.

| File | | What it is |
| --- | --- | --- |
| \`${name}.zip\` | ${size(name + '.zip')} | The whole site. Unpack it, run \`python3 -m http.server 8000\` in the folder and open http://localhost:8000: no internet needed. Or put the folder on any host for plain files. \`README.txt\` in it says more. |
| \`${name}.car\` | ${size(name + '.car')} | The same folder as one IPFS file. |
| \`${name}.bundle\` | ${size(name + '.bundle')} | The source with its history: \`git clone ${name}.bundle exercises\`. |

The folder's address on IPFS, which anybody who has the files can work out again (\`node tools/cid.mjs <folder>\`):

\`\`\`
${cid}
\`\`\`

To hold what you downloaded to this release: \`sha256sum -c SHA256SUMS\` (on a Mac \`shasum -a 256 -c SHA256SUMS\`).
${!keys.length ? '' : !by ? `
v2 is not signed in this release. An app that is installed takes it from its own address and from no other.
` : `
v2 is signed. An app that is installed takes this build from any address that it knows, on the word of that signature. To check it by hand, in the folder:

\`\`\`
echo 'exercises ${by}' > signers
ssh-keygen -Y verify -f signers -I exercises -n exercises-release -s v2/release.json.sig < v2/release.json
\`\`\`
`}`);
  console.log(`${name}, ${files.length} files, from ${commit.slice(0, 7)}\n${cid}`);
  for (const file of made) console.log(`  ${size(file).padStart(8)}  ${file}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
