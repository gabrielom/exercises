// Signs what this device leaves at a relay (roadmap, milestone 10). A relay
// takes a message only with the signature of whoever wrote it, on a curve that
// no browser knows (secp256k1, BIP-340). So a small library does it, as its
// author publishes it, without a change: vendor/noble-secp256k1.js. Its licence
// is in THIRD-PARTY.txt.
//
// The signature tells a relay whose message it is, and no more hangs on it.
// What the message says was sealed before, with the browser's own encryption,
// and that is also how a device finds out that somebody has changed it.
//
// The app gets this file through __exv2.signing (boot.js) the first time that
// something has to be signed. Both functions take and give plain bytes.
import { schnorr } from "./vendor/noble-secp256k1.3c634f12acf108c6.js";

// The public half of a secret: 32 bytes each.
export const publicKey = secret => schnorr.getPublicKey(secret);

// The signature of a hash of 32 bytes: 64 bytes. Random bytes of the browser's
// go into each one, as BIP-340 advises, and the library checks its own work.
export const sign = (hash, secret) => schnorr.signAsync(hash, secret);
