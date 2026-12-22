import test from "node:test";
import assert from "node:assert/strict";
import { create, pick, view, levels } from "../game.js";
for (const [i, l] of levels.entries())
  test(l.name + " / две копии каждого предмета и победа", () => {
    const g = create(i);
    assert.equal(g.cards.length, l.pairs * 2);
    for (let n = 0; n < l.pairs; n++) {
      const a = g.cards.indexOf(n),
        b = g.cards.lastIndexOf(n);
      assert.notEqual(a, b);
      pick(g, a);
      pick(g, b);
    }
    assert.equal(g.status, "won");
    assert.equal(g.score, l.pairs * 100 + 10 * (l.limit - l.pairs));
    assert.equal(pick(g, 0), false);
  });
test("повтор одной карточки не тратит ход", () => {
  const g = create(0);
  pick(g, 0);
  assert.equal(pick(g, 0), false);
  assert.equal(g.moves, 0);
});
test("чужие позиции скрыты после несовпадения и нового открытия", () => {
  const g = create(0);
  g.cards = [0, 1, 0, 1];
  pick(g, 0);
  pick(g, 1);
  pick(g, 2);
  assert.deepEqual(view(g).cards, [null, null, 0, null]);
});
test("лимит исчерпан", () => {
  const g = create(0);
  g.limit = 1;
  pick(g, 0);
  pick(
    g,
    g.cards.findIndex((x) => x !== g.cards[0]),
  );
  assert.equal(g.status, "lost");
});
test("последний ход может принести победу", () => {
  const g = create(0);
  g.limit = 1;
  g.cards = [0, 0];
  pick(g, 0);
  pick(g, 1);
  assert.equal(g.status, "won");
});
test("Speed Run: серверный дедлайн и защита от позднего хода", () => {
  const g = create(0, "speed", 1, 1000);
  assert.equal(g.deadline, 66000);
  assert.equal(pick(g, 0, 66000), true);
  assert.equal(g.status, "lost");
  assert.equal(g.open.length, 0);
  assert.equal(pick(g, 1, 66001), false);
});
test("Endless: сложность и комбо", () => {
  const g = create(0, "endless", 7);
  assert.equal(g.limit, 12);
  g.cards = [0, 0, 1, 1, 2, 2];
  pick(g, 0);
  pick(g, 1);
  pick(g, 2);
  pick(g, 3);
  assert.equal(g.combo, 2);
  pick(g, 4);
  pick(g, 5);
  assert.equal(g.status, "won");
  assert.equal(g.maxCombo, 3);
});
