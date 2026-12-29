// Whose signature counts (shell/elsewhere.js): one that ssh-keygen has made
// with a key that the build names, for this and nothing else. And how the
// keys and the addresses in that file get into a build (tools/assemble-v2.mjs).
//
//   node --test tests/signed.test.mjs
//
// It needs ssh-keygen. A machine of one's own that has none leaves its tests
// out, and GitHub does not. What an app does with a build that is signed, and
// with one that is not, is asked in a browser (tests/v2/elsewhere.spec.cjs).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import signing from './signing.cjs';

const { newKey, signature, shellWith } = signing;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exercises-signed-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = fs.readFileSync(path.join(REPO, 'shell', 'elsewhere.js'));
const { signedBy } = await import('data:text/javascript;base64,' + source.toString('base64'));

const LIST = Buffer.from('{\n "format": 1,\n "name": "exercises-v2",\n "seq": 2000\n}\n');
const NOBODY = { message: 'no key that this build knows has signed it' }, NOT_RIGHT = { message: 'its signature is not right' };

// ————— the program that a Mac has —————

// Made by OpenSSH 9.6 on 29 December 2026 with a key that is gone.
const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKyotkGml60aE3EZ04t8a71pBScRpRFQZzZcVnCBJXfg a key for these tests';
const MADE = {
  sha512: `-----BEGIN SSH SIGNATURE-----
U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgrKi2QaaXrRoTcRnTi3xrvWkFJx
GlEVBnNlxWcIEld+AAAAARZXhlcmNpc2VzLXJlbGVhc2UAAAAAAAAABnNoYTUxMgAAAFMA
AAALc3NoLWVkMjU1MTkAAABAuyc+M07CjhgDcTuAsHahVgDW0pkP/fzGIH9SV9MQQy2uDD
n39bGAqnGQt4ZesD5g6S4Cdg5nmkcr21Wl85nDAw==
-----END SSH SIGNATURE-----
`,
  sha256: `-----BEGIN SSH SIGNATURE-----
U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgrKi2QaaXrRoTcRnTi3xrvWkFJx
GlEVBnNlxWcIEld+AAAAARZXhlcmNpc2VzLXJlbGVhc2UAAAAAAAAABnNoYTI1NgAAAFMA
AAALc3NoLWVkMjU1MTkAAABAYSygkvWu+hXZv/maGMvXiB/93KD/6bIyJKjvmQN2Y4g6oN
0Uqyj5CtdrBMaLfrphavtQQUxtVw5YRrt+LwWtAg==
-----END SSH SIGNATURE-----
`,
  forAnotherPurpose: `-----BEGIN SSH SIGNATURE-----
U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgrKi2QaaXrRoTcRnTi3xrvWkFJx
GlEVBnNlxWcIEld+AAAAAEZmlsZQAAAAAAAAAGc2hhNTEyAAAAUwAAAAtzc2gtZWQyNTUx
OQAAAEApYtTlqbeNgU6z9l8v0lRWrBtNG4JzECwMRwVJZGpd22wbqzuyblyIxnhe9NZA3h
50rNsbT4jhINhSwQ0FA1IA
-----END SSH SIGNATURE-----
`,
};

test('what ssh-keygen has signed for this is right, with either of its hashes', async () => {
  assert.equal(await signedBy(LIST, MADE.sha512, [KEY]), KEY);
  assert.equal(await signedBy(LIST, MADE.sha256, [KEY]), KEY);
  await assert.rejects(signedBy(LIST, MADE.forAnotherPurpose, [KEY]), NOBODY);
  await assert.rejects(signedBy(LIST, MADE.sha512, [newKey().line]), NOBODY);
});

const has = spawnSync('ssh-keygen', ['-?'], { encoding: 'utf8' }).error === undefined;
const ssh = (args, input) => { const { status, stdout, stderr } = spawnSync('ssh-keygen', args, { cwd: tmp, input, encoding: 'utf8' }); return { status, said: stdout + stderr }; };

test('the commands that docs/rewrite/M9.md names, and the signatures that the tests make themselves', { skip: !has && !process.env.CI && 'there is no ssh-keygen here' }, async () => {
  assert.deepEqual(ssh(['-q', '-t', 'ed25519', '-N', '', '-C', 'exercises-release', '-f', 'a-key']), { status: 0, said: '' });
  const line = fs.readFileSync(path.join(tmp, 'a-key.pub'), 'utf8').trim();
  fs.writeFileSync(path.join(tmp, 'release.json'), LIST);
  assert.equal(ssh(['-Y', 'sign', '-f', 'a-key', '-n', 'exercises-release', 'release.json']).status, 0);
  assert.equal(await signedBy(LIST, fs.readFileSync(path.join(tmp, 'release.json.sig'), 'utf8'), [line]), line);

  // The other way round: the program takes for right and for wrong what the tests make for right and for wrong.
  const key = newKey('somebody'), verify = (made, list = LIST) => {
    fs.writeFileSync(path.join(tmp, 'signers'), 'exercises ' + key.line + '\n');
    fs.writeFileSync(path.join(tmp, 'made.sig'), made);
    return ssh(['-Y', 'verify', '-f', 'signers', '-I', 'exercises', '-n', 'exercises-release', '-s', 'made.sig'], list).status;
  };
  for (const hash of ['sha512', 'sha256']) assert.equal(verify(signature(LIST, key, { hash })), 0, hash);
  assert.notEqual(verify(signature(LIST, key, { purpose: 'file' })), 0);
  assert.notEqual(verify(signature(LIST, newKey())), 0);
  assert.notEqual(verify(signature(LIST, key), Buffer.concat([LIST, Buffer.from(' ')])), 0);
});

// ————— and nothing else —————

const inside = made => Buffer.from(made.split('\n').slice(1, -2).join(''), 'base64');
const around = bytes => `-----BEGIN SSH SIGNATURE-----\n${bytes.toString('base64')}\n-----END SSH SIGNATURE-----\n`;

test('a signature with one bit changed, a byte less or a byte more is no signature', async () => {
  const key = newKey(), right = inside(signature(LIST, key));
  assert.equal(await signedBy(LIST, around(right), [key.line]), key.line, 'the way it is taken apart here changes nothing');
  assert.equal(right.length, 187);
  for (let at = 0; at < right.length; at++) {
    const other = Buffer.from(right);
    other[at] ^= 1 << (at % 8);
    await assert.rejects(signedBy(LIST, around(other), [key.line]), at < right.length - 64 ? NOBODY : NOT_RIGHT, `one bit changed in byte ${at}`);
    await assert.rejects(signedBy(LIST, around(right.subarray(0, at)), [key.line]), NOBODY, `cut after ${at} bytes`);
  }
  await assert.rejects(signedBy(LIST, around(Buffer.concat([right, Buffer.alloc(1)])), [key.line]), NOBODY, 'a byte after it');
  await assert.rejects(signedBy(LIST, around(Buffer.concat([Buffer.alloc(1), right])), [key.line]), NOBODY, 'a byte before it');
});

test('a list with one bit changed is not the one that was signed', async () => {
  const key = newKey(), made = signature(LIST, key);
  for (let at = 0; at < LIST.length; at++) {
    const other = Buffer.from(LIST);
    other[at] ^= 1;
    await assert.rejects(signedBy(other, made, [key.line]), NOT_RIGHT, `one bit changed in byte ${at}`);
  }
  for (const other of [Buffer.alloc(0), LIST.subarray(1), LIST.subarray(0, -1), Buffer.concat([LIST, LIST])]) await assert.rejects(signedBy(other, made, [key.line]), NOT_RIGHT);
});

test('what is in the place of a signature and is none', async () => {
  const key = newKey(), made = signature(LIST, key);
  for (const other of ['', 'signed', '<h1>404</h1>', made.replaceAll('SSH', 'PGP'), made.slice(0, -40), made.slice(30), around(Buffer.alloc(0)), around(Buffer.alloc(187)),
    '-----BEGIN SSH SIGNATURE-----\n?%$\n-----END SSH SIGNATURE-----\n', signature(LIST, key, { version: 2 }), signature(LIST, key, { purpose: 'exercises-releases' }), signature(LIST, key, { hash: 'sha384' })]) {
    await assert.rejects(signedBy(LIST, other, [key.line]), NOBODY, other.slice(0, 90));
  }
  await assert.rejects(signedBy(LIST, made, []), NOBODY, 'and a build that names no key takes nobody\'s');
  // While there is no key, there are no other addresses in this repository's build either.
  const lists = await import('data:text/javascript;base64,' + source.toString('base64'));
  if (!lists.SIGNERS.length) assert.deepEqual([lists.MIRRORS, lists.STORES, lists.others('https://example.org/v2/', () => {})], [[], [], null]);
});

test('one right signature is enough, wherever it stands', async () => {
  const [before, after, other] = [newKey('before'), newKey('after'), newKey('other')];
  const both = signature(LIST, before) + signature(LIST, after);
  assert.equal(await signedBy(LIST, both, [before.line]), before.line);
  assert.equal(await signedBy(LIST, both, [after.line]), after.line);
  assert.equal(await signedBy(LIST, both, [other.line, after.line, before.line]), before.line, 'the first that is found');
  await assert.rejects(signedBy(LIST, both, [other.line]), NOBODY);
  const stale = signature(Buffer.from('another list'), before);
  await assert.rejects(signedBy(LIST, stale + signature(LIST, other), [before.line]), NOT_RIGHT);
  assert.equal(await signedBy(LIST, stale + signature(LIST, after), [before.line, after.line]), after.line);
  assert.equal(await signedBy(LIST, signature(LIST, after).replaceAll('\n', '\r\n'), [after.line]), after.line, 'a file that went through Windows');
});

// ————— the lists in a build —————

const A_KEY = newKey('exercises-release').line;
let made = 0;
function assembled(lists, ...more) {
  const shell = shellWith(lists, path.join(tmp, `shell-${++made}`)), out = path.join(tmp, `v2-${made}`);
  const { status, stderr } = spawnSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--shell', shell, '--out', out, '--quick', ...more], { cwd: REPO, encoding: 'utf8' });
  const page = status === 0 ? fs.readFileSync(path.join(out, 'index.html'), 'utf8') : '';
  return { status, said: stderr, may: (page.match(/content="[^"]*connect-src ([^;"]*);/) || [])[1] };
}

test('a build names in its page whom it may ask, and those are the ones in its lists', () => {
  assert.equal(assembled({ SIGNERS: [], MIRRORS: [], STORES: [] }).may, "'self'");
  assert.equal(assembled({ SIGNERS: [A_KEY], MIRRORS: [], STORES: [] }).may, "'self'");
  assert.equal(assembled({
    SIGNERS: [A_KEY, newKey('').line.trim()],
    MIRRORS: ['https://example.org/exercises/', 'https://gateway.example/ipns/k51qzi5uqu5d/', 'https://example.net/'],
    STORES: ['https://blossom.example/'],
  }).may, "'self' https://example.org/exercises/ https://gateway.example/ipns/k51qzi5uqu5d/ https://example.net/ https://blossom.example/");
});

test('a list with a mistake in it stops the build', () => {
  const stops = (lists, why, ...more) => {
    const { status, said } = assembled({ SIGNERS: [A_KEY], MIRRORS: [], STORES: [], ...lists }, ...more);
    assert.equal(status, 1, JSON.stringify(lists));
    assert.match(said, why, JSON.stringify(lists));
  };
  const wrong = [
    'http://example.org/exercises/', 'https://example.org/exercises', 'https://example.org', '//example.org/', 'example.org/', 'https://*.example.org/', '*', "'unsafe-inline'",
    'https://example.org/;script-src *;/', 'https://example.org/ https://example.net/', 'https://example.org/"><script>/', 'https://name:word@example.org/', 'https://example.org/a/../b/',
    'https://EXAMPLE.org/', 'https://example.org/?at=/', 'https://example.org/#/', 'data:,/', 'https://example.org:443/',
  ];
  for (const at of wrong) stops({ MIRRORS: ['https://example.com/', at] }, /an address begins with https:\/\//);
  stops({ STORES: ['http://example.org/'] }, /an address begins with https:\/\//);
  stops({ SIGNERS: [], MIRRORS: ['https://example.org/'] }, /no key to tell a build by/);
  stops({ SIGNERS: [], STORES: ['https://example.org/'] }, /no key to tell a build by/);
  const cut = A_KEY.replace(/^(\S+ \S{40})\S/, '$1');
  for (const line of [cut, A_KEY.replace('ssh-ed25519 ', 'ssh-rsa '), A_KEY.replace(/^\S+ /, ''), A_KEY + '\nssh-ed25519 more', '-----BEGIN OPENSSH PRIVATE KEY-----', '', A_KEY.replace(' AAAAC3NzaC1lZDI1NTE5', ' AAAAC3NzaC1lZDI1NTE6')]) {
    stops({ SIGNERS: [line] }, /not the line of an Ed25519 key/);
  }
});
