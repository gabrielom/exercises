// Keys and signatures for the tests, in the form in which OpenSSH writes them
// (PROTOCOL.sshsig): what "ssh-keygen -Y sign" leaves in a .sig file. The keys
// are made when a test asks for one and are gone with it. No key that signs
// lies in this repository, not even one for tests.
//
// tests/signed.test.mjs holds this to the program itself.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const field = bytes => { const length = Buffer.alloc(4); length.writeUInt32BE(bytes.length); return Buffer.concat([length, bytes]); };
const KIND = Buffer.from('ssh-ed25519');

// A new key: what signs, and the line that ssh-keygen would write into its .pub file.
function newKey(name = 'a test') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const blob = Buffer.concat([field(KIND), field(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))]);
  return { privateKey, blob, line: `${KIND} ${blob.toString('base64')} ${name}` };
}

// The .sig file for these bytes. `purpose` is what ssh-keygen is given after -n.
function signature(bytes, key, { purpose = 'exercises-release', hash = 'sha512', version = 1 } = {}) {
  const what = [Buffer.from(purpose), Buffer.alloc(0), Buffer.from(hash)].map(field);
  const signed = Buffer.concat([Buffer.from('SSHSIG'), ...what, field(crypto.createHash(hash).update(bytes).digest())]);
  const sealed = Buffer.concat([field(KIND), field(crypto.sign(null, signed, key.privateKey))]);
  const all = Buffer.concat([Buffer.from('SSHSIG'), Buffer.from([0, 0, 0, version]), field(key.blob), ...what, field(sealed)]);
  return `-----BEGIN SSH SIGNATURE-----\n${all.toString('base64').replace(/.{70}(?=.)/g, '$&\n')}\n-----END SSH SIGNATURE-----\n`;
}

// A copy of shell/ whose build knows these keys and addresses, in a folder that is not there yet:
// `{ SIGNERS: […], MIRRORS: […] }`. With `patience` it gives a silent host fewer milliseconds.
function shellWith(lists, folder, patience) {
  fs.cpSync(path.join(__dirname, '..', 'shell'), folder, { recursive: true });
  const file = path.join(folder, 'elsewhere.js');
  let code = fs.readFileSync(file, 'utf8');
  const put = (line, other) => {
    if (code.split(line).length !== 2) throw new Error(`shell/elsewhere.js does not have this once: ${line}`);
    code = code.replace(line, () => other);
  };
  for (const [name, list] of Object.entries(lists)) {
    const [line] = code.match(new RegExp(`^export const ${name} = \\[[^\\]]*\\];$`, 'm')) || [`export const ${name} = [];`];
    put(line, `export const ${name} = ${JSON.stringify(list)};`);
  }
  if (patience) put('const PATIENCE = 15000;', `const PATIENCE = ${patience};`);
  fs.writeFileSync(file, code);
  return folder;
}

module.exports = { newKey, signature, shellWith };
