export function normalizeLayoutSeed(seed, fallback = 42) {
  const value = Number(seed);
  return Number.isFinite(value) ? value >>> 0 : fallback >>> 0;
}

export function mixSeed(...values) {
  return values.reduce((hash, value) => {
    for (const character of String(value)) {
      hash = ((hash * 33) ^ character.codePointAt(0)) >>> 0;
    }
    return hash >>> 0;
  }, 5381);
}

export function createSeededRandom(seed) {
  let state = normalizeLayoutSeed(seed) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
