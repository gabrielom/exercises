// A newer build from somewhere else than the app's own address.
//
// v2 is fetched from the address it was installed from, and so is every newer
// build of it. That address is one host and one account: it can be blocked,
// taken down or lost. Copies of the site on other hosts are no help to an app
// that is installed already, unless it knows where they are and can tell them
// from a forgery. This file is both: the other addresses, and the keys.
//
// No host is trusted. What makes a build from elsewhere as good as one from
// the app's own address is a signature over its release.json, made on the
// owner's machine with a key that lies nowhere else (docs/rewrite/M9.md says
// how). release.json lists every file with its hash, so the one signature
// covers them all. A host can keep a newer build back. It cannot make one, and
// it cannot change one.
//
// The three lists belong to the build that has them. The next build is taken
// on the word of a key that came with this one, so a key is changed by a build
// that the old key has signed. And the page's policy (index.html) lets it ask
// its own address and the ones listed here: tools/assemble-v2.mjs writes them
// into that line. Nobody else is ever asked.
//
// Nothing here asks by itself. boot.js does (lookForUpdate), and only when the
// app's own address does not answer, or when somebody taps "look for a newer
// build" and it has none. The tools that make a release check its signature
// with this same file, so it needs nothing that only a page has.

// Whose signature counts: a line each, as ssh-keygen writes it into the .pub
// file of a key ("ssh-ed25519 AAAA… name"). One of them is enough. Without a
// key there may be no other address either: tools/assemble-v2.mjs stops at one.
export const SIGNERS = [];

// Folders on other hosts with the whole site in them, as it comes out of a
// release's zip: "https://example.org/exercises/" has v2 in its folder "v2". A
// gateway to IPFS that keeps a name is one as well
// ("https://gateway.example/ipns/<name>/"). The host has to let other sites
// read what it hands out ("access-control-allow-origin: *").
export const MIRRORS = [];

// Servers that keep files under their SHA-256 and hand them out at
// "https://example.org/<sha256>", as Blossom servers do. They do not know which
// build is the newest, so they are asked for files and never for a build.
export const STORES = [];

// ————— the signature —————
// It is made by a program that a Mac, Linux and Windows have already:
//
//   ssh-keygen -Y sign -f <the key> -n exercises-release v2/release.json
//
// which writes release.json.sig beside it. The name after -n says what a
// signature is for: one that was made with the same key for something else is
// not right here.
const FOR = "exercises-release";
const HASHES = { sha512: "SHA-512", sha256: "SHA-256" };

const bytesOf = ascii => Uint8Array.from(ascii, c => c.charCodeAt(0));
const joined = (...parts) => Uint8Array.from(parts.flatMap(part => [...part]));
const field = bytes => joined([0, 0, 0, bytes.length], bytes);      // none here is longer than 255

/**
 * The one of `signers` who has signed `bytes`. `signature` is what ssh-keygen
 * wrote, or several of those one after the other: while a key is being
 * changed, a build is signed with both. An error says why it is nobody.
 *
 * A signature has one form (OpenSSH's PROTOCOL.sshsig), and in it stands what
 * is known here already: the key, what it is for, and which hash was taken. So
 * nothing is read out of it but its last 64 bytes. What stands before them has
 * to be, to the byte, what it is for one of these keys.
 */
export async function signedBy(bytes, signature, signers = SIGNERS) {
  let why = "no key that this build knows has signed it";
  for (const [, base64] of signature.matchAll(/-----BEGIN SSH SIGNATURE-----([^-]*)-----END SSH SIGNATURE-----/g)) {
    let given;
    try { given = atob(base64); } catch { continue; }
    for (const signer of signers) {
      const key = bytesOf(atob(signer.split(" ")[1]));
      for (const [hash, algorithm] of Object.entries(HASHES)) {
        const what = joined(...[FOR, "", hash].map(text => field(bytesOf(text))));
        const before = joined(bytesOf("SSHSIG\0\0\0\x01"), field(key), what, [0, 0, 0, 83], field(bytesOf("ssh-ed25519")), [0, 0, 0, 64]);
        if (given.length !== before.length + 64 || !given.startsWith(String.fromCharCode(...before))) continue;
        const known = await crypto.subtle.importKey("raw", key.slice(-32), "Ed25519", false, ["verify"])
          .catch(e => { throw new Error("this browser cannot check its signature (" + e.message + ")"); });
        const digest = new Uint8Array(await crypto.subtle.digest(algorithm, bytes));
        if (await crypto.subtle.verify("Ed25519", known, bytesOf(given.slice(-64)), joined(bytesOf("SSHSIG"), what, field(digest)))) return signer;
        why = "its signature is not right";
      }
    }
  }
  throw new Error(why);
}

// ————— the addresses —————
// How long one of them may be silent before it is given up, in milliseconds.
// One that is blocked often gives no answer at all, and a browser would wait
// minutes for it. (Nothing is said to them but what a browser says to every
// site: the address of the app that asks, and no cookies.)
const PATIENCE = 15000;

/**
 * The other addresses, as seen from the folder that v2 runs in (`scope`), or
 * null when there are none to ask. `read` fetches an address (boot.js).
 */
export function others(scope, read) {
  const folders = MIRRORS.map(at => ({ at, patience: PATIENCE, url: file => new URL("v2/" + file.path, at).href }))
    .filter(place => place.url({ path: "" }) !== scope);
  const places = [...folders, ...STORES.map(at => ({ at, patience: PATIENCE, url: file => new URL(file.sha256, at).href }))];
  if (!places.length) return null;

  /**
   * A build that is newer than `above`, signed, and in one of the folders,
   * with the places to fetch its files from. And for the Diagnostics screen,
   * what each folder had to say: some may still be asked when this ends,
   * because the first that has one will do. If another has a newer one still,
   * the next look finds it.
   */
  async function newest(name, above) {
    const said = folders.map(({ at }) => ({ at, said: "no answer yet" }));
    const asked = folders.map(async (place, i) => {
      const get = (path, most) => read(place.url({ path }), path, { patience: PATIENCE, most });
      try {
        const [list, signature] = await Promise.all([get("release.json", 4e6), get("release.json.sig", 1e5)]);
        const text = bytes => new TextDecoder().decode(bytes);
        // Nothing of the list is looked at before its signature is.
        await signedBy(list, text(signature));
        const release = JSON.parse(text(list));
        if (release.format !== 1 || release.name !== name || !release.files || !release.entry) throw new Error("it is not a build that this one can follow");
        if (!(release.seq > above)) throw new Error("nothing newer");
        said[i].said = "a newer build";
        // Any other place may have some of the files too, and the hash says whether a file is the right one.
        return { release, from: [place, ...places.filter(other => other !== place)] };
      } catch (e) { said[i].said = e.message; throw e; }
    });
    return { said, ...await Promise.any(asked).catch(() => ({ release: null, from: [] })) };
  }
  return { places, newest, patience: PATIENCE };
}
