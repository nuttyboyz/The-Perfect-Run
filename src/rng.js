// Seeded randomness + value noise used by world gen, textures and synced effects.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashInt(x, y, seed) {
  let h = (seed | 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

// Value noise; when `period` is set the noise tiles seamlessly (used for textures).
/* (fps, round 57: the ground height (world.heightAt) runs this for every blood drop, body and aim ray, about 55 times a frame in a fight, and each
   call made about 300 bytes of garbage: every lattice value, every octave and every hash came back from its own function call as a new heap number.
   The octave loops now work the lattice hash out in place, so a whole fbm call leaves one number behind. Same arithmetic, same values to the bit;
   noiseOld() keeps the old code for the check in tools.) */
export function makeNoise(seed, period = 0) {
  const S = seed | 0, P = period;
  // the value at lattice point (ix, iy): hashInt(ix, iy, seed) after the period wrap, written out in each caller below
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const tx = x - ix, ty = y - iy, fx = tx * tx * (3 - 2 * tx), fy = ty * ty * (3 - 2 * ty);
    let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
    if (P) { x0 = ((x0 % P) + P) % P; x1 = ((x1 % P) + P) % P; y0 = ((y0 % P) + P) % P; y1 = ((y1 % P) + P) % P; }
    const mx0 = Math.imul(x0 | 0, 374761393), mx1 = Math.imul(x1 | 0, 374761393), my0 = Math.imul(y0 | 0, 668265263), my1 = Math.imul(y1 | 0, 668265263);
    let h = S ^ mx0 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const a = (h >>> 0) / 4294967296;
    h = S ^ mx1 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const b = (h >>> 0) / 4294967296;
    h = S ^ mx0 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const c = (h >>> 0) / 4294967296;
    h = S ^ mx1 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const d = (h >>> 0) / 4294967296;
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  /* (fps, round 60: fbmW leaves its answer in out[0] instead of returning it, so a caller in optimised code reads it without a new heap
     number for the result; the ground height takes three of these per lookup. fbm returns the same value from the same code.) */
  const out = new Float64Array(1);
  function fbm(x, y, oct = 5, lac = 2, gain = 0.5) { fbmW(x, y, oct, lac, gain); return out[0]; }
  function fbmW(x, y, oct = 5, lac = 2, gain = 0.5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const X = x * f, Y = y * f, ix = Math.floor(X), iy = Math.floor(Y);
      const tx = X - ix, ty = Y - iy, fx = tx * tx * (3 - 2 * tx), fy = ty * ty * (3 - 2 * ty);
      let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
      if (P) { x0 = ((x0 % P) + P) % P; x1 = ((x1 % P) + P) % P; y0 = ((y0 % P) + P) % P; y1 = ((y1 % P) + P) % P; }
      const mx0 = Math.imul(x0 | 0, 374761393), mx1 = Math.imul(x1 | 0, 374761393), my0 = Math.imul(y0 | 0, 668265263), my1 = Math.imul(y1 | 0, 668265263);
      let h = S ^ mx0 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const a = (h >>> 0) / 4294967296;
      h = S ^ mx1 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const b = (h >>> 0) / 4294967296;
      h = S ^ mx0 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const c = (h >>> 0) / 4294967296;
      h = S ^ mx1 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const d = (h >>> 0) / 4294967296;
      sum += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    out[0] = sum / norm;
  }
  /* (round 60: fbmW of (x * s + ox, y * s), the scaling done here: a decimal handed to a function that is not inlined is a new heap number,
     and the ground height handed six of them a lookup. Same arithmetic, same values.) */
  function fbmXZ(px, py, s, ox, oct) {
    const x = ox === 0 ? px * s : px * s + ox, y = py * s, lac = 2, gain = 0.5;
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const X = x * f, Y = y * f, ix = Math.floor(X), iy = Math.floor(Y);
      const tx = X - ix, ty = Y - iy, fx = tx * tx * (3 - 2 * tx), fy = ty * ty * (3 - 2 * ty);
      let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
      if (P) { x0 = ((x0 % P) + P) % P; x1 = ((x1 % P) + P) % P; y0 = ((y0 % P) + P) % P; y1 = ((y1 % P) + P) % P; }
      const mx0 = Math.imul(x0 | 0, 374761393), mx1 = Math.imul(x1 | 0, 374761393), my0 = Math.imul(y0 | 0, 668265263), my1 = Math.imul(y1 | 0, 668265263);
      let h = S ^ mx0 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const a = (h >>> 0) / 4294967296;
      h = S ^ mx1 ^ my0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const b = (h >>> 0) / 4294967296;
      h = S ^ mx0 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const c = (h >>> 0) / 4294967296;
      h = S ^ mx1 ^ my1; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const d = (h >>> 0) / 4294967296;
      sum += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    out[0] = sum / norm;
  }
  // Ridged noise for cracks/veins/rock strata.
  function ridged(x, y, oct = 5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(noise2(x * f, y * f) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }
  return { noise2, fbm, fbmW, fbmXZ, out, ridged };
}

// The noise as it was before round 57, for the bit-for-bit check (tools only).
export function noiseOld(seed, period = 0) {
  function lattice(ix, iy) {
    if (period) {
      ix = ((ix % period) + period) % period;
      iy = ((iy % period) + period) % period;
    }
    return hashInt(ix, iy, seed);
  }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const a = lattice(ix, iy), b = lattice(ix + 1, iy);
    const c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  function fbm(x, y, oct = 5, lac = 2, gain = 0.5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise2(x * f, y * f);
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    return sum / norm;
  }
  function ridged(x, y, oct = 5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(noise2(x * f, y * f) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }
  return { noise2, fbm, ridged };
}

export const randRange = (r, a, b) => a + r() * (b - a);
export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
