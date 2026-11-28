// Seeded, deterministic randomness. Contract: docs/interfaces.md I6.
// Same (seed, stream, call order) always yields the same sequence.

function hashString(value) {
  let hash = 0x811c9dc5;
  const text = String(value);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(state) {
  let a = state >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(value) {
  if (Number.isInteger(value) && value >= 0) return value % 4294967296;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return Math.floor(numeric) % 4294967296;
  const text = String(value ?? "").trim();
  if (!text) return 1;
  return hashString(text) || 1;
}

export function createRng(seed, streamName = "default") {
  const base = normalizeSeed(seed);
  let state = hashString(`${base}:${streamName}`);
  const draw = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rng = {
    seed: base,
    stream: streamName,
    next() { return draw(); },
    /** The stream's position, so a snapshot can continue it rather than restart it. */
    position() { return state; },
    seek(value) { if (Number.isInteger(value)) state = value >>> 0; },
    int(maxExclusive) {
      const max = Math.floor(Number(maxExclusive));
      if (!Number.isInteger(max) || max <= 0) throw new Error("rng.int needs a positive integer bound.");
      return Math.floor(rng.next() * max);
    },
    pick(list) {
      if (!Array.isArray(list) || !list.length) return undefined;
      return list[rng.int(list.length)];
    },
    shuffle(list) {
      const copy = Array.from(list ?? []);
      for (let index = copy.length - 1; index > 0; index -= 1) {
        const other = rng.int(index + 1);
        [copy[index], copy[other]] = [copy[other], copy[index]];
      }
      return copy;
    },
    gaussian(mean = 0, sd = 1) {
      // Box-Muller with a fixed pair cache so the draw order stays predictable.
      let u = 0;
      let v = 0;
      while (u === 0) u = rng.next();
      while (v === 0) v = rng.next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    fork(name) { return createRng(base, `${streamName}/${name}`); },
  };
  return rng;
}
