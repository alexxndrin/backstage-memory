import { randomInt, randomUUID } from "node:crypto";
export const levels = [
  { name: "Soundcheck", pairs: 6, limit: 16 },
  { name: "Backstage", pairs: 8, limit: 21 },
  { name: "Showtime", pairs: 10, limit: 26 },
];
export function create(level) {
  const { pairs, limit } = levels[level];
  const cards = Array.from({ length: pairs * 2 }, (_, i) => i % pairs);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return {
    id: randomUUID(),
    level,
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
export function pick(g, i) {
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
    }
    if (g.found.length === g.cards.length) {
      g.status = "won";
      g.score = g.found.length * 50 + 10 * (g.limit - g.moves);
    } else if (g.moves >= g.limit) g.status = "lost";
  }
  return true;
}
