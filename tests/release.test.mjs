// What a release is made of: the address of a folder on IPFS (tools/cid.mjs),
// and the files that tools/release.mjs puts together.
//
//   node --test tests/release.test.mjs
//
// It needs git and Python 3, and no browser. That the app runs from the zip is
// asked in a browser (tests/v2/release.spec.cjs).

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { filesIn, pack, unpack } from '../tools/cid.mjs';
import { signer, site, zip } from '../tools/release.mjs';
import signing from './signing.cjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exercises-release-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
// Files as lines that can be compared: two lists of megabytes that differ are more than a test can print.
const listed = files => files.map(([name, content]) => `${name}  ${content.length}  ${sha256(content)}`).sort();
const text = length => Buffer.alloc(length, 'Exercises ');

// ————— an address —————

// A folder with what can go wrong in one: names whose order is another one in
// JavaScript than in bytes, a file beside a folder whose name it begins with,
// an empty file, one content under two names, a length that is the first to
// need two bytes, and files on both sides of the 1 MiB at which they are cut.
const FOLDER = [
  ['twice', Buffer.from('one\n')], ['a.txt', Buffer.from('one\n')], ['a/b/c.txt', Buffer.from('deep\n')], ['a/none', text(0)],
  ['b', text(3)], ['B', text(4)], ['\u{1D4B3}', text(5)], ['\uFB01', text(6)],
  ['v2/128', text(128)], ['v2/just', text(1048576)], ['v2/over', text(1048577)], ['v2/thrice', text(3 * 1048576 + 7)],
];
const ITS_ADDRESS = 'bafybeiaez5jbd4ga6xkwpq7wfz64qpidkerxqxov2iiixnrrb5oq5a5nvi';

test('a file and a folder have the addresses that the profile names', () => {
  // From the profile itself: https://specs.ipfs.tech/ipips/ipip-0499 and https://specs.ipfs.tech/unixfs/.
  assert.equal(pack(Buffer.from('hello world')).cid, 'bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e');
  assert.equal(pack(Buffer.from('hello world\n')).cid, 'bafkreifjjcie6lypi6ny7amxnfftagclbuxndqonfipmb64f2km2devei4');
  assert.equal(pack(Buffer.alloc(0)).cid, 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku');
  assert.equal(pack([]).cid, 'bafybeiczsscdsbs7ffqz55asqdf3smv6klcw3gofszvwlyarci47bgf354');
});

test('and those that another program gives them', () => {
  // Said by ipfs-unixfs-importer 17.1.2 from npm, set to the same profile, on 29 December 2026.
  assert.equal(pack(FOLDER).cid, ITS_ADDRESS);
  assert.equal(pack([...FOLDER].reverse()).cid, ITS_ADDRESS, 'in whatever order the files are given');
  assert.equal(pack(text(1048576)).cid, 'bafkreihjxwl4bbh7mrs3cjzooq4pobpkormdu3sjzgm4xi3lf4uhyledfa');
  assert.equal(pack(text(1048577)).cid, 'bafybeictgj4ur64tyv6mj4bre6yogc3qdf7dutpv3gxqfls4gche6csm2e');
  assert.equal(pack(text(3 * 1048576 + 7)).cid, 'bafybeif2c4uy6on22ddqv3njityq2mohwhbw67d6cwkcp5nevrtwjnunj4');
});

test('a folder comes out of its CAR file as it went in', () => {
  const { cid, car } = pack(FOLDER);
  const out = unpack(car);
  assert.equal(out.cid, cid);
  assert.deepEqual(listed(out.files), listed(FOLDER));
  assert.deepEqual(listed(unpack(pack(text(1048577)).car).files), listed([['', text(1048577)]]), 'a file alone has no name');
  // The three large files begin with the same 1 MiB. They are 5 MiB together, and 3 without what is there twice.
  assert.ok(car.length > 3 * 1048576 && car.length < 3.1 * 1048576, `what is there twice is written once (${car.length} bytes)`);
});

test('a CAR file with anything wrong in it is refused', () => {
  const { car } = pack(FOLDER);
  for (const [at, what] of [[30, 'in the address it begins with'], [58, 'in the version of its format'], [200, 'in a list of names'], [car.length >> 1, 'in a file'], [car.length - 1, 'in the last byte']]) {
    const other = Buffer.from(car);
    other[at] ^= 1;
    assert.throws(() => unpack(other), undefined, `one bit changed ${what}`);
  }
  assert.throws(() => unpack(car.subarray(0, car.length - 1)), /stops in the middle/);
  // The last block taken away as a whole.
  const { car: two } = pack([['a', Buffer.from('first')], ['b', Buffer.from('last')]]);
  assert.throws(() => unpack(two.subarray(0, two.length - (1 + 36 + 4))), /a block is missing: bafkrei\w+, of b/);
  assert.throws(() => unpack(Buffer.from('PK\x03\x04 is a zip')), /stops in the middle|not a CAR file/);
});

test('no name leads out of the folder', () => {
  for (const name of ['../out', 'a/../../out', '/out', 'a//b', '.', '', 'a\\b', 'a\0b']) assert.throws(() => pack([[name, text(1)]]), /not a name for a file/, JSON.stringify(name));
  assert.throws(() => pack([['a', text(1)], ['a', text(2)]]), /there twice/);
  assert.throws(() => pack([['a', text(1)], ['a/b', text(2)]]), /a file and a folder of one name/);
  assert.throws(() => pack([['a/b', text(1)], ['a', text(2)]]), /there twice/);
  // And not from a CAR file that says so, with every address in it right: the name "xx" of a
  // folder becomes "..", and the folder's list gets the address that it then has.
  const { car } = pack([['xx/file', text(1)]]);
  const HEAD = 59, ADDRESS = 36, length = car[HEAD];
  const list = Buffer.from(car.subarray(HEAD + 1 + ADDRESS, HEAD + 1 + length));
  list.write('..', list.indexOf('xx'));
  const other = Buffer.concat([car.subarray(0, HEAD + 1 + ADDRESS), list, car.subarray(HEAD + 1 + length)]);
  const address = createHash('sha256').update(list).digest();
  address.copy(other, other.indexOf(car.subarray(HEAD + 5, HEAD + 1 + ADDRESS)));
  address.copy(other, HEAD + 5);
  assert.throws(() => unpack(other), /not a name for a file: ".."/);
});

test('what would need another way of cutting is refused, and not given a wrong address', () => {
  // One byte too many, without the memory for them.
  assert.throws(() => pack(Object.defineProperty(text(1), 'length', { value: 1024 * 1048576 + 1 })), /more than 1 GiB/);
  const names = count => Array.from({ length: count }, (_, i) => [`name-${String(i).padStart(6, '0')}`, text(0)]);
  // A name of eleven letters takes 55 bytes in the list, and the list may have 262,144.
  assert.match(pack(names(4766)).cid, /^bafybei/);
  assert.throws(() => pack(names(4767)), /too many names/);
});

test('tools/cid.mjs by hand', () => {
  const cid = (...args) => spawnSync(process.execPath, [path.join(REPO, 'tools', 'cid.mjs'), ...args], { cwd: tmp, encoding: 'utf8' });
  for (const [name, content] of [...FOLDER, ['.hidden', text(9)]]) {
    fs.mkdirSync(path.dirname(path.join(tmp, 'folder', name)), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'folder', name), content);
  }
  assert.equal(cid('folder').stdout, ITS_ADDRESS + '\n', 'what has a dot in front of its name is no part of it');
  assert.equal(cid('folder/v2/just').stdout, 'bafkreihjxwl4bbh7mrs3cjzooq4pobpkormdu3sjzgm4xi3lf4uhyledfa\n');
  fs.writeFileSync(path.join(tmp, 'folder.car'), pack(FOLDER).car);
  assert.equal(cid('folder.car').stdout, ITS_ADDRESS + '\n');
  assert.equal(cid('folder.car', '--out', 'unpacked').status, 0);
  assert.deepEqual(listed(filesIn(path.join(tmp, 'unpacked'))), listed(FOLDER));
  assert.match(cid('folder.car', '--out', 'unpacked').stderr, /there is something at unpacked already/);
  assert.equal(cid('folder.car', '--out', 'unpacked').status, 1);
  for (const wrong of [[], ['folder', '--out', 'unpacked'], ['folder.car', '--out'], ['folder.car', '--in', 'x']]) assert.match(cid(...wrong).stderr, /^node tools\/cid\.mjs </, 'how it is used: ' + wrong.join(' '));
});

// ————— a release —————

// A checkout of its own, with what a release is made from and a little more.
const git = (folder, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function checkout(name) {
  const root = path.join(tmp, name);
  for (const [file, content] of site(REPO).filter(([file]) => file !== 'README.txt')) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  fs.mkdirSync(path.join(root, 'tools'));
  for (const tool of ['cid.mjs', 'release.mjs']) fs.copyFileSync(path.join(REPO, 'tools', tool), path.join(root, 'tools', tool));
  fs.writeFileSync(path.join(root, 'README.md'), 'The repository has one of its own.\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'A build');
  return root;
}
const make = (root, out, { zone = 'UTC', more = [] } = {}) => spawnSync(process.execPath, [path.join(root, 'tools', 'release.mjs'), '--out', out, ...more], { cwd: tmp, encoding: 'utf8', env: { ...process.env, TZ: zone } });

test('the site is what the two apps ask for, and nothing else of the repository', () => {
  const files = new Map(site(REPO)), names = [...files.keys()];
  const release = JSON.parse(files.get('v2/release.json'));
  const pictures = kind => fs.readdirSync(path.join(REPO, 'img', kind)).filter(name => name.endsWith('.webp')).map(name => `img/${kind}/${name}`);
  assert.deepEqual(names.filter(name => name.startsWith('img/')), [...pictures('gen'), ...pictures('thumb')].sort());
  assert.deepEqual(names.filter(name => name.startsWith('v2/')), ['release.json', 'sw.js', ...Object.keys(release.files), ...Object.keys(release.optional)].map(name => 'v2/' + name).sort());
  assert.deepEqual(names.filter(name => !/^(v2|img|icons|js)\//.test(name)), ['LICENSE', 'README.txt', 'THIRD-PARTY.txt', 'css/style.css', 'index.html', 'manifest.webmanifest', 'sw.js']);
  for (const folder of ['js', 'icons']) assert.deepEqual(names.filter(name => name.startsWith(folder + '/')), fs.readdirSync(path.join(REPO, folder)).map(name => `${folder}/${name}`).sort());
  assert.deepEqual(names, [...names].sort());
});

test('a release: the zip, the CAR file, the source, their hashes and what is said of them', () => {
  const root = checkout('whole');
  git(root, 'branch', 'a-branch-of-my-own');
  const first = make(root, 'first');
  assert.equal(first.status, 0, first.stderr);
  const out = path.join(tmp, 'first'), read = file => fs.readFileSync(path.join(out, file));
  const { version, id, seq } = JSON.parse(fs.readFileSync(path.join(root, 'v2', 'release.json')));
  const name = `exercises-${version}-${id}`;
  assert.deepEqual(fs.readdirSync(out).sort(), [`${name}.bundle`, `${name}.car`, `${name}.zip`, 'NOTES.md', 'SHA256SUMS'].sort());

  // The zip and the CAR file are the site, both of them.
  const files = site(root), { cid } = pack(files);
  const inCar = unpack(read(name + '.car'));
  assert.equal(inCar.cid, cid);
  assert.deepEqual(listed(inCar.files), listed(files));
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', path.join(out, name + '.zip'), path.join(tmp, 'by-python')]);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'by-python')), [name], 'it unpacks into one folder');
  assert.deepEqual(listed(filesIn(path.join(tmp, 'by-python', name))), listed(files));
  // As others see the zip: nothing wrong in it, files that all may read, from the time of the build.
  const seen = JSON.parse(execFileSync('python3', ['-I', '-c', `
import datetime, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    print(json.dumps([z.testzip(), sorted({(oct(i.external_attr >> 16), i.create_system, i.compress_type, datetime.datetime(*i.date_time, tzinfo=datetime.timezone.utc).timestamp()) for i in z.infolist()})]))
`, path.join(out, name + '.zip')], { encoding: 'utf8' }));
  assert.deepEqual(seen, [null, [['0o100644', 3, 0, seq - (seq % 2)]]]);

  // The source: a clone of it is the commit, and nothing else of the checkout has come along.
  const commit = git(root, 'rev-parse', 'HEAD');
  assert.equal(git(root, 'bundle', 'list-heads', path.join(out, name + '.bundle')), commit + ' HEAD');
  git(tmp, 'clone', '-q', path.join(out, name + '.bundle'), 'cloned');
  assert.equal(git(path.join(tmp, 'cloned'), 'rev-parse', 'HEAD'), commit);
  assert.equal(git(path.join(tmp, 'cloned'), 'status', '--porcelain'), '');

  // The hashes, and the words.
  assert.equal(String(read('SHA256SUMS')), ['zip', 'car', 'bundle'].map(end => `${sha256(read(`${name}.${end}`))}  ${name}.${end}\n`).join(''));
  const notes = String(read('NOTES.md'));
  for (const said of [cid, commit, id, version, 'classic 1.99', `${name}.zip`, `${name}.car`, `${name}.bundle`]) assert.ok(notes.includes(said), `the notes name ${said}`);
  assert.ok(first.stdout.includes(cid));

  // Made again, from a later commit that has the same site and in another part of the world: the same zip and the same CAR file.
  fs.writeFileSync(path.join(root, 'README.md'), 'Other words.\n');
  assert.match(make(root, 'dirty').stderr, /changes that are not committed/);
  assert.ok(!fs.existsSync(path.join(tmp, 'dirty')), 'and nothing is written then');
  git(root, 'commit', '-q', '-a', '-m', 'Other words');
  assert.equal(make(root, 'second', { zone: 'Asia/Tokyo' }).status, 0);
  for (const end of ['zip', 'car']) assert.ok(read(`${name}.${end}`).equals(fs.readFileSync(path.join(tmp, 'second', `${name}.${end}`))), end);

  // Without the whole history there is no source to pass on.
  git(tmp, 'clone', '-q', '--depth', '1', 'file://' + root, 'shallow');
  assert.match(make(path.join(tmp, 'shallow'), 'cut').stderr, /only a part of the history/);
});

test('no release of a site that is not what its lists say', () => {
  const root = checkout('wrong');
  const { files, thumbs } = JSON.parse(fs.readFileSync(path.join(root, 'v2', 'release.json')));
  const refused = (what, file, change, why) => {
    const at = path.join(root, file), before = fs.existsSync(at) ? fs.readFileSync(at) : null;
    change(at, before);
    assert.throws(() => site(root), why, what);
    if (before) fs.writeFileSync(at, before); else fs.rmSync(at);
  };
  const flipped = (at, before) => { const other = Buffer.from(before); other[other.length >> 1] ^= 1; fs.writeFileSync(at, other); };
  const app = 'v2/' + Object.keys(files).find(name => name.endsWith('.wasm')), thumb = `img/thumb/${Object.keys(thumbs.files)[7]}`;
  refused('another byte in the app', app, flipped, /is not the file that v2\/release\.json lists/);
  refused('another byte in a thumbnail', thumb, flipped, /img\/thumb\/.+ is not the file that v2\/release\.json lists/);
  refused('a byte more', app, (at, before) => fs.writeFileSync(at, Buffer.concat([before, Buffer.alloc(1)])), /is not the file/);
  refused('a file that is missing', app, at => fs.rmSync(at), /ENOENT.+\.wasm/);
  refused('a file of the classic app that is missing', 'js/sync.js', at => fs.rmSync(at), /ENOENT.+sync\.js/);
  refused('a file that no list has', 'v2/app/left-over.mjs', at => fs.writeFileSync(at, 'x'), /does not list v2\/app\/left-over\.mjs/);
  refused('a drawing code that the licences do not speak of', 'THIRD-PARTY.txt', (at, before) => fs.writeFileSync(at, String(before).replace(/skiko\.[0-9a-f]{16}\.wasm/, 'skiko.wasm')), /THIRD-PARTY\.txt was not written for app\/skiko\.[0-9a-f]{16}\.wasm/);
  refused('a worker without its list', 'sw.js', at => fs.writeFileSync(at, 'const FILES = [];'), /no longer has the list/);
  assert.ok(site(root).length > 250, 'and put back, it is one again');
});

test('a build that names keys is released with a signature of one of them, and the notes say how to check it', async () => {
  const root = checkout('signed'), v2 = path.join(root, 'v2'), list = path.join(v2, 'release.json'), its = list + '.sig';
  const { newKey, signature, shellWith } = signing, key = newKey('exercises-release');
  const commit = () => { git(root, 'add', '-A'); git(root, 'commit', '-q', '--allow-empty', '-m', 'Another build'); };
  const refused = (out, why, ...more) => {
    commit();
    const { status, stderr } = make(root, out, { more });
    assert.equal(status, 1, stderr);
    assert.match(stderr, why);
    assert.ok(!fs.existsSync(path.join(tmp, out)), 'and nothing is written');
  };
  const notes = out => fs.readFileSync(path.join(tmp, out, 'NOTES.md'), 'utf8');

  // The build of this repository names no key while there is none.
  const { keys } = await signer(site(root));
  if (!keys.length) {
    assert.equal(make(root, 'no-keys').status, 0);
    assert.doesNotMatch(notes('no-keys'), /signed/);
    fs.writeFileSync(its, signature(fs.readFileSync(list), key));
    refused('no-key-for-it', /names no key to check it with/, '--unsigned');
  }

  fs.rmSync(v2, { recursive: true });
  execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--shell', shellWith({ SIGNERS: [newKey('another').line, key.line] }, path.join(tmp, 'its-shell')), '--out', v2], { cwd: REPO });
  refused('without', /is not signed, and this build names keys: ssh-keygen -Y sign /);
  assert.equal(make(root, 'tried', { more: ['--unsigned'] }).status, 0, 'only to try it out');
  assert.match(notes('tried'), /v2 is not signed in this release/);
  fs.writeFileSync(its, signature(fs.readFileSync(list), newKey('exercises-release')));
  refused('by-another', /release\.json\.sig: no key that this build knows has signed it/);
  refused('by-another-still', /release\.json\.sig: no key that this build knows has signed it/, '--unsigned');
  fs.writeFileSync(its, signature(Buffer.concat([fs.readFileSync(list), Buffer.from('\n')]), key));
  refused('of-another', /release\.json\.sig: its signature is not right/, '--unsigned');

  fs.writeFileSync(its, signature(fs.readFileSync(list), key));
  commit();
  const { status, stderr } = make(root, 'right');
  assert.equal(status, 0, stderr);
  const files = site(root), { version, id } = JSON.parse(fs.readFileSync(list)), name = `exercises-${version}-${id}`;
  assert.deepEqual(await signer(files), { keys: (await signer(files)).keys, by: key.line });
  assert.ok(files.some(([file]) => file === 'v2/release.json.sig'), 'it goes along, for whoever has the folder');
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', path.join(tmp, 'right', name + '.zip'), path.join(tmp, 'signed-zip')]);
  // The two lines in the notes, as somebody would type them who has unpacked the zip.
  const typed = notes('right').match(/```\n(echo [\s\S]*?)```/)[1];
  assert.match(typed, new RegExp(key.line.split(' ')[1].replaceAll('+', '\\+')));
  if (!process.env.CI && spawnSync('ssh-keygen', ['-?']).error) return;
  const check = () => spawnSync('sh', ['-e', '-c', typed], { cwd: path.join(tmp, 'signed-zip', name), encoding: 'utf8' });
  assert.deepEqual([check().status, /^Good "exercises-release" signature for exercises/.test(check().stdout)], [0, true], check().stderr);
  fs.appendFileSync(path.join(tmp, 'signed-zip', name, 'v2', 'release.json'), ' ');
  assert.notEqual(check().status, 0);
});

test('a zip is written as its format says', () => {
  // Two files, one of them with a name that is not ASCII, at a time in the last second of a day.
  const made = zip([['a.txt', Buffer.from('one\n')], ['é/b', Buffer.alloc(0)]], 'top', Date.UTC(2026, 11, 31, 23, 59, 59) / 1000);
  fs.writeFileSync(path.join(tmp, 'small.zip'), made);
  const seen = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    print(json.dumps([[i.filename, list(i.date_time), z.read(i).decode()] for i in z.infolist()]))
`, path.join(tmp, 'small.zip')], { encoding: 'utf8' }));
  assert.deepEqual(seen, [['top/a.txt', [2026, 12, 31, 23, 59, 58], 'one\n'], ['top/é/b', [2026, 12, 31, 23, 59, 58], '']]);
});
