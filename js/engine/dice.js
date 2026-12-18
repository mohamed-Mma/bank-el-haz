// محرك النرد مع مولّد أرقام عشوائية قابل للتكرار (للالختبارات)
export function nextRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function rollDie(state) {
  return 1 + Math.floor(nextRandom(state) * 6);
}

export function rollDice(state) {
  const d1 = rollDie(state);
  const d2 = rollDie(state);
  return { d1, d2, total: d1 + d2, isDouble: d1 === d2 };
}

export function shuffle(state, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
