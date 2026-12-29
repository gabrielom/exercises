// The address of a file or a folder on IPFS (its CID), worked out from what is
// in it and from nothing else, and a folder packed into one file under that
// address (a CAR file). Whoever has the same files gets the same address. So
// it says whether a copy is the real one, wherever the copy came from.
//
//   node tools/cid.mjs <file or folder>            says its address
//   node tools/cid.mjs <file.car>                  holds every block in it to the block's own
//                                                  address, and says the address of the whole
//   node tools/cid.mjs <file.car> --out <folder>   the same, and unpacks it into a new folder
//
// How a folder is cut into blocks decides its address, and for years each
// program did that in a way of its own. Since 2026 there is one that they
// agree on, the profile "unixfs-v1-2025" (https://specs.ipfs.tech/ipips/ipip-0499),
// and this is that one: CID version 1, SHA-256, files cut every 1 MiB, the
// pieces kept as they are, and a folder written as the list of its names.
//
// No dependencies: Node's own modules only.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PIECE = 1048576;             // the bytes of a file that go into one block
const PIECES = 1024;               // a file of more pieces than this gets another level of lists, which nothing here needs
const NAMES = 262144;              // and a folder whose list is longer than this is split up, which nothing here needs either

const RAW = 0x55;                  // a block that is a file's bytes
const LIST = 0x70;                 // a block that names other blocks ("dag-pb")

const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

// ————— how numbers and addresses are written —————

/** A number in as few bytes as it needs: seven bits in each, the lowest first. */
function varint(n) {
  const out = [];
  while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
  return Buffer.from([...out, n]);
}
// The two kinds of field in a protobuf message that a block has.
const bytesField = (field, body) => Buffer.concat([varint(field * 8 + 2), varint(body.length), body]);
const numberField = (field, n) => Buffer.concat([varint(field * 8), varint(n)]);

/** An address: version 1, which kind of block, and the SHA-256 (0x12, 32 bytes long) of what is in it. */
const addressOf = (kind, data) => Buffer.concat([Buffer.from([1, kind, 0x12, 32]), createHash('sha256').update(data).digest()]);
const ADDRESS = 36;

/** An address as people write it: a "b", which names the alphabet, and then five bits in each letter. */
function spelled(address) {
  const letters = 'abcdefghijklmnopqrstuvwxyz234567';
  const bits = [...address].map(byte => byte.toString(2).padStart(8, '0')).join('');
  return 'b' + bits.match(/.{1,5}/g).map(five => letters[parseInt(five.padEnd(5, '0'), 2)]).join('');
}

// ————— files and folders as blocks —————
//
// A block is { address, data }. `whole` is how many bytes it comes to with
// all the blocks under it, which the block above writes down.

const leaf = data => ({ address: addressOf(RAW, data), data, whole: data.length });

function listOf(links, about) {
  const data = Buffer.concat([
    ...links.map(({ name, to }) => bytesField(2, Buffer.concat([bytesField(1, to.address), bytesField(2, Buffer.from(name)), numberField(3, to.whole)]))),
    bytesField(1, about),
  ]);
  return { address: addressOf(LIST, data), data, whole: links.reduce((sum, { to }) => sum + to.whole, data.length) };
}

/** The blocks of a file. The first one stands for it. */
function fileBlocks(content) {
  if (content.length <= PIECE) return [leaf(content)];
  if (content.length > PIECE * PIECES) throw new Error('a file of more than 1 GiB: this does not know how to cut it');
  const pieces = [];
  for (let at = 0; at < content.length; at += PIECE) pieces.push(leaf(content.subarray(at, at + PIECE)));
  const about = Buffer.concat([numberField(1, 2), numberField(3, content.length), ...pieces.map(piece => numberField(4, piece.whole))]);
  return [listOf(pieces.map(to => ({ name: '', to })), about), ...pieces];
}

/** The blocks of a folder, a Map from each name to a file's bytes or to another such Map. The first one stands for it. */
function folderBlocks(folder) {
  const inside = [...folder].sort(([a], [b]) => byBytes(a, b))
    .map(([name, what]) => ({ name, blocks: what instanceof Map ? folderBlocks(what) : fileBlocks(what) }));
  const list = listOf(inside.map(({ name, blocks: [to] }) => ({ name, to })), numberField(1, 1));
  if (list.data.length > NAMES) throw new Error('a folder of too many names: this does not know how to split its list');
  return [list, ...inside.flatMap(({ blocks }) => blocks)];
}

const isName = name => !!name && name !== '.' && name !== '..' && !/[/\\\0]/.test(name);

/** Files given as [path, bytes], as folders in folders. */
function folderOf(files) {
  const top = new Map();
  for (const [name, content] of files) {
    const parts = name.split('/'), last = parts.pop();
    let folder = top;
    for (const part of parts) {
      if (!folder.has(part)) folder.set(part, new Map());
      folder = folder.get(part);
      if (!(folder instanceof Map)) throw new Error(`a file and a folder of one name: ${name}`);
    }
    if (![...parts, last].every(isName)) throw new Error(`not a name for a file: ${JSON.stringify(name)}`);
    if (folder.has(last)) throw new Error(`there twice: ${name}`);
    folder.set(last, content);
  }
  return top;
}

/**
 * A file (its bytes) or a folder (its files as [path, bytes], in any order):
 * its address, and all of it as one CAR file.
 */
export function pack(what) {
  const blocks = Buffer.isBuffer(what) ? fileBlocks(what) : folderBlocks(folderOf(what));
  const [{ address }] = blocks;
  const once = new Map(blocks.map(block => [block.address.toString('hex'), block]));
  const parts = [head(address), ...[...once.values()].map(({ address, data }) => Buffer.concat([address, data]))];
  return { cid: spelled(address), car: Buffer.concat(parts.flatMap(part => [varint(part.length), part])) };
}

/** What a CAR file begins with: { roots: [address], version: 1 }, as CBOR writes it. */
const head = address => Buffer.concat([
  Buffer.from([0xa2, 0x65]), Buffer.from('roots'), Buffer.from([0x81, 0xd8, 0x2a, 0x58, ADDRESS + 1, 0]), address,
  Buffer.from([0x67]), Buffer.from('version'), Buffer.from([1]),
]);

/** The files of a folder on the disk as [path, bytes]. A name with a dot in front is left out, as the profile has it. */
export function filesIn(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => !entry.name.startsWith('.')).flatMap(entry => {
    const at = path.join(folder, entry.name);
    if (entry.isDirectory()) return filesIn(at).map(([name, content]) => [entry.name + '/' + name, content]);
    if (!entry.isFile()) throw new Error(`neither a file nor a folder: ${at}`);
    return [[entry.name, fs.readFileSync(at)]];
  });
}

// ————— out of a CAR file again —————

/** Takes numbers and pieces off the front of some bytes. */
function reader(data) {
  let at = 0;
  const take = length => {
    if (at + length > data.length) throw new Error('it stops in the middle');
    return data.subarray(at, at += length);
  };
  const number = () => {
    let n = 0;
    for (let place = 1; ; place *= 128) {
      const [byte] = take(1);
      n += (byte & 127) * place;
      if (!Number.isSafeInteger(n)) throw new Error('a number that is too large to be one');
      if (byte < 128) return n;
    }
  };
  return { done: () => at === data.length, take, number, piece: () => take(number()) };
}

/** What a protobuf message says under a field: a list, because it can say it several times. */
function said(message, field) {
  const { done, number, piece } = reader(message), out = [];
  while (!done()) {
    const tag = number(), kind = tag % 8;
    if (kind !== 0 && kind !== 2) throw new Error('a block with a field that none has');
    const value = kind === 0 ? number() : piece();
    if (Math.floor(tag / 8) === field) out.push(value);
  }
  return out;
}

/**
 * What is in a CAR file: the address of the whole, and its files as [path,
 * bytes] (one with the path "" when the whole is a single file). Every block
 * is held to its own address and all are found from the first one, so the
 * files are what the address says, whoever made or sent the CAR file. Throws
 * when one is not, or is missing.
 */
export function unpack(car) {
  const { done, piece } = reader(car);
  const first = piece(), root = first.subarray(-ADDRESS - 9, -9);
  if (root.length !== ADDRESS || !first.equals(head(root))) throw new Error('this is not a CAR file of one file or folder');
  const blocks = new Map();
  while (!done()) {
    const block = piece(), address = block.subarray(0, ADDRESS), data = block.subarray(ADDRESS);
    if (![RAW, LIST].includes(address[1]) || !address.equals(addressOf(address[1], data))) throw new Error(`a block is not what its address says: ${spelled(address)}`);
    blocks.set(address.toString('hex'), data);
  }
  const files = [];
  const visit = (address, name) => {
    const data = blocks.get(address.toString('hex'));
    if (!data) throw new Error(`a block is missing: ${spelled(address)}${name && `, of ${name}`}`);
    if (address[1] === RAW) return files.push([name, data]);
    const links = said(data, 2).map(link => ({ to: said(link, 1)[0], called: String(said(link, 2)[0]) }));
    const [kind] = said(said(data, 1)[0], 1);
    if (kind === 1) {
      for (const { to, called } of links) {
        if (!isName(called)) throw new Error(`not a name for a file: ${JSON.stringify(called)}`);
        visit(to, name ? name + '/' + called : called);
      }
    } else if (kind === 2) {
      const from = files.length;
      for (const { to } of links) visit(to, name);
      files.push([name, Buffer.concat(files.splice(from).map(([, content]) => content))]);
    } else throw new Error(`neither a file nor a folder: ${spelled(address)}`);
  };
  visit(root, '');
  return { cid: spelled(root), files };
}

// ————— by hand —————

function main([what, option, folder]) {
  if (!what || (option && (option !== '--out' || !folder || !what.endsWith('.car')))) throw new Error('node tools/cid.mjs <file, folder or file.car> [--out <a new folder for what is in the .car>]');
  if (fs.statSync(what).isDirectory()) return console.log(pack(filesIn(what)).cid);
  if (!what.endsWith('.car')) return console.log(pack(fs.readFileSync(what)).cid);
  const { cid, files } = unpack(fs.readFileSync(what));
  console.log(cid);
  console.error(`${files.length} files, ${files.reduce((sum, [, content]) => sum + content.length, 0)} bytes, and every one is what this address says.`);
  if (!folder) return;
  if (fs.existsSync(folder)) throw new Error(`there is something at ${folder} already`);
  for (const [name, content] of files) {
    const at = path.join(folder, name || path.basename(what, '.car'));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, content);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
