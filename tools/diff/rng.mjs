// A small seeded random source, so that a failing case can be made again from
// its seed. (xoshiro128**, seeded through splitmix32.)

export function rng(seed) {
  let h = seed >>> 0;
  const next32 = () => {
    h = (h + 0x9e3779b9) | 0;
    let z = h;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  const s = [next32(), next32(), next32(), next32()];
  const rotl = (x, k) => (x << k) | (x >>> (32 - k));
  const u32 = () => {
    const result = Math.imul(rotl(Math.imul(s[1], 5), 7), 9) >>> 0;
    const t = s[1] << 9;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3];
    s[2] ^= t;
    s[3] = rotl(s[3], 11);
    return result;
  };
  const r = {
    u32,
    /** A float in [0, 1). */
    float: () => (u32() * 0x200000 + (u32() >>> 11)) / 0x20000000000000,
    /** A whole number from 0 to n - 1. */
    int: n => Math.floor(r.float() * n),
    /** A whole number from a to b, both included. */
    between: (a, b) => a + r.int(b - a + 1),
    chance: p => r.float() < p,
    pick: list => list[r.int(list.length)],
    /** Picks by weight: pairs of [weight, value]. */
    weighted: pairs => {
      let total = 0;
      for (const [w] of pairs) total += w;
      let at = r.float() * total;
      for (const [w, v] of pairs) { at -= w; if (at < 0) return v; }
      return pairs[pairs.length - 1][1];
    },
    shuffle: list => {
      const a = [...list];
      for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    },
  };
  return r;
}
