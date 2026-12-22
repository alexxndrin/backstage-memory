import { randomInt, randomUUID } from "node:crypto";
export const levels = [
  { name: "Soundcheck", pairs: 6, limit: 16 },
  { name: "Backstage", pairs: 8, limit: 21 },
  { name: "Showtime", pairs: 10, limit: 26 },
];
export const modes = ["classic", "speed", "endless"];
export const speedSeconds = [65, 90, 120];
export function create(level, mode = "classic", wave = 1, now = Date.now()) {
  const { pairs, limit: standard } = levels[level];
  const limit =
    mode === "endless"
      ? Math.max(pairs + 5, standard - Math.floor((wave - 1) / 3) * 2)
      : standard;
  const cards = Array.from({ length: pairs * 2 }, (_, i) => i % pairs);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return {
    id: randomUUID(),
    level,
    mode,
    wave,
    deadline: mode === "speed" ? now + speedSeconds[level] * 1000 : null,
    combo: 0,
    maxCombo: 0,
    cards,
    limit,
    moves: 0,
    found: [],
    open: [],
    version: 0,
    status: "playing",
    score: 0,
  };
}
export function view(g) {
  return {
    ...g,
    cards: g.cards.map((c, i) =>
      g.found.includes(i) || g.open.includes(i) ? c : null,
    ),
  };
}
export function expire(g, now = Date.now()) {
  if (g?.status === "playing" && g.mode === "speed" && now >= g.deadline) {
    g.status = "lost";
    g.open = [];
    g.version++;
    g.reason = "time";
    return true;
  }
  return false;
}
export function pick(g, i, now = Date.now()) {
  if (expire(g, now)) return true;
  if (
    g.status !== "playing" ||
    !Number.isInteger(i) ||
    i < 0 ||
    i >= g.cards.length ||
    g.found.includes(i) ||
    (g.open.length === 1 && g.open[0] === i)
  )
    return false;
  if (g.open.length === 2) g.open = [];
  g.open.push(i);
  g.version++;
  if (g.open.length === 2) {
    g.moves++;
    if (g.cards[g.open[0]] === g.cards[i]) {
      g.found.push(...g.open);
      g.open = [];
      g.combo = (g.combo || 0) + 1;
      g.maxCombo = Math.max(g.maxCombo || 0, g.combo);
    } else g.combo = 0;
    if (g.found.length === g.cards.length) {
      g.status = "won";
      g.score =
        g.found.length * 50 +
        10 * (g.limit - g.moves) +
        (g.mode === "speed"
          ? Math.max(0, Math.ceil((g.deadline - now) / 1000)) * 5
          : 0);
    } else if (g.moves >= g.limit) g.status = "lost";
  }
  return true;
}
