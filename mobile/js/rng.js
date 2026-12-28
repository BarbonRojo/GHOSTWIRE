/* Python's random.Random(str), reproduced, so a seed gives the same world on the phone and in the terminal game. */
{
const g = globalThis;
const M64 = (1n << 64n) - 1n;
const primes = n => { const p = []; for (let i = 2; p.length < n; i++) if (p.every(q => i % q)) p.push(i); return p; };
const root = (v, k) => { let x = 1n << BigInt(Math.ceil(v.toString(2).length / k) + 1); for (;;) { const y = k === 2 ? (x + v / x) / 2n : (2n * x + v / (x * x)) / 3n; if (y >= x) return x; x = y; } };
const K = primes(80).map(p => root(BigInt(p) << 192n, 3) & M64);
const H0 = primes(8).map(p => root(BigInt(p) << 128n, 2) & M64);
const rot = (x, n) => ((x >> n) | (x << (64n - n))) & M64;

g.sha512 = bytes => {
  const len = bytes.length, size = Math.ceil((len + 17) / 128) * 128, b = new Uint8Array(size), H = H0.slice();
  b.set(bytes); b[len] = 128;
  new DataView(b.buffer).setBigUint64(size - 8, BigInt(len * 8));
  const dv = new DataView(b.buffer), w = new Array(80);
  for (let o = 0; o < size; o += 128) {
    for (let i = 0; i < 16; i++) w[i] = dv.getBigUint64(o + i * 8);
    for (let i = 16; i < 80; i++) {
      const a = w[i - 15], c = w[i - 2];
      w[i] = (w[i - 16] + (rot(a, 1n) ^ rot(a, 8n) ^ (a >> 7n)) + w[i - 7] + (rot(c, 19n) ^ rot(c, 61n) ^ (c >> 6n))) & M64;
    }
    let [A, B, C, D, E, F, G, h] = H;
    for (let i = 0; i < 80; i++) {
      const t1 = (h + (rot(E, 14n) ^ rot(E, 18n) ^ rot(E, 41n)) + ((E & F) ^ (~E & M64 & G)) + K[i] + w[i]) & M64;
      const t2 = ((rot(A, 28n) ^ rot(A, 34n) ^ rot(A, 39n)) + ((A & B) ^ (A & C) ^ (B & C))) & M64;
      h = G; G = F; F = E; E = (D + t1) & M64; D = C; C = B; B = A; A = (t1 + t2) & M64;
    }
    [A, B, C, D, E, F, G, h].forEach((v, i) => { H[i] = (H[i] + v) & M64; });
  }
  const out = new Uint8Array(64), od = new DataView(out.buffer);
  H.forEach((v, i) => od.setBigUint64(i * 8, v));
  return out;
};
g.shaHex = s => [...sha512(new TextEncoder().encode(s))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');

g.Rand = class {
  constructor(seed) {
    const a = new TextEncoder().encode(String(seed)), h = sha512(a), all = new Uint8Array(a.length + 64);
    all.set(a); all.set(h, a.length);
    const key = [];
    for (let e = all.length; e > 0; e -= 4) key.push(((all[e - 4] || 0) << 24 | (all[e - 3] || 0) << 16 | (all[e - 2] || 0) << 8 | all[e - 1]) >>> 0);
    const m = this.m = new Uint32Array(624);
    m[0] = 19650218;
    for (let i = 1; i < 624; i++) m[i] = Math.imul(1812433253, m[i - 1] ^ (m[i - 1] >>> 30)) + i;
    let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k; k--) {
      m[i] = (m[i] ^ Math.imul(m[i - 1] ^ (m[i - 1] >>> 30), 1664525)) + key[j] + j;
      if (++i >= 624) { m[0] = m[623]; i = 1; }
      if (++j >= key.length) j = 0;
    }
    for (let k = 623; k; k--) {
      m[i] = (m[i] ^ Math.imul(m[i - 1] ^ (m[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= 624) { m[0] = m[623]; i = 1; }
    }
    m[0] = 0x80000000;
    this.i = 624; this.spare = null;
  }
  next() {
    const m = this.m;
    if (this.i >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (m[k] & 0x80000000) | (m[(k + 1) % 624] & 0x7fffffff);
        m[k] = m[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.i = 0;
    }
    let y = m[this.i++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }
  random() { const a = this.next() >>> 5, b = this.next() >>> 6; return (a * 67108864 + b) / 9007199254740992; }
  below(n) { const k = 32 - Math.clz32(n); let r; do r = this.next() >>> (32 - k); while (r >= n); return r; }
  int(a, b) { return a + this.below(b - a + 1); }
  pick(xs) { return xs[this.below(xs.length)]; }
  uniform(a, b) { return a + (b - a) * this.random(); }
  shuffle(xs) { for (let i = xs.length - 1; i > 0; i--) { const j = this.below(i + 1); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; }
  sample(pop, k) {
    const n = pop.length, out = [];
    let set = 21;
    if (k > 5) set += 4 ** Math.ceil(Math.log(k * 3) / Math.log(4));
    if (n <= set) { const p = [...pop]; for (let i = 0; i < k; i++) { const j = this.below(n - i); out.push(p[j]); p[j] = p[n - i - 1]; } }
    else { const seen = new Set(); for (let i = 0; i < k; i++) { let j; do j = this.below(n); while (seen.has(j)); seen.add(j); out.push(pop[j]); } }
    return out;
  }
  gauss(mu, s) {
    let z = this.spare; this.spare = null;
    if (z === null) { const x = this.random() * 2 * Math.PI, r = Math.sqrt(-2 * Math.log(1 - this.random())); z = Math.cos(x) * r; this.spare = Math.sin(x) * r; }
    return mu + z * s;
  }
  expo(l) { return -Math.log(1 - this.random()) / l; }
  lognorm(mu, s) {
    const c = 4 * Math.exp(-0.5) / Math.sqrt(2);
    let z;
    for (;;) { const u = this.random(), v = 1 - this.random(); z = c * (u - 0.5) / v; if (z * z / 4 <= -Math.log(v)) break; }
    return Math.exp(mu + z * s);
  }
};
}
