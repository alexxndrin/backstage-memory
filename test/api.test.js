import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, db } from "../app.js";
import { randomBytes } from "node:crypto";
const agent = request.agent(app);
const data = {
  login: "qa_" + randomBytes(8).toString("hex"),
  password: "pass_test_707",
};
after(async () => {
  await db.query("delete from users where login=$1", [data.login]);
  await db.end();
});
test("запрос без доступа", () => request(app).get("/api/progress").expect(401));
test("регистрация, хэш и дубликат", async () => {
  await agent.post("/api/auth/register").send(data).expect(201);
  const u = (await db.query("select * from users where login=$1", [data.login]))
    .rows[0];
  assert.notEqual(u.password_hash, data.password);
  await agent.post("/api/auth/register").send(data).expect(409);
});
test("вход, параллельные ходы, прогресс, завершение и отзыв сессии", async () => {
  const login = await agent.post("/api/auth/login").send(data).expect(200);
  const old = login.headers["set-cookie"][0].split(";")[0];
  const auth =
    "Bearer " + (await agent.post("/api/auth/refresh").expect(200)).body.access;
  const post = (path, body) =>
    agent
      .post("/api/" + path)
      .set("Authorization", auth)
      .send(body);
  const read = () => agent.get("/api/progress").set("Authorization", auth);
  await post("games", { level: 1 }).expect(403);
  const { game } = (await post("games", { level: 0 }).expect(201)).body;
  assert.ok(game.cards.every((v) => v === null));
  const input = { id: game.id, index: 0, version: 0 };
  await post("flips", { ...input, score: 999 }).expect(422);
  const results = await Promise.all([
    post("flips", input),
    post("flips", input),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const g = (await read().expect(200)).body.game;
  assert.equal(g.version, 1);
  assert.notEqual(g.cards[0], null);
  const cards = (
    await db.query("SELECT game FROM users WHERE login=$1", [data.login])
  ).rows[0].game.cards;
  let state = g;
  for (const value of new Set(cards)) {
    for (const index of [cards.indexOf(value), cards.lastIndexOf(value)]) {
      if (index === 0) continue;
      state = (
        await post("flips", { index, id: g.id, version: state.version }).expect(
          200,
        )
      ).body.game;
    }
  }
  assert.equal(state.status, "won");
  assert.equal((await read()).body.best[0], state.score);
  await agent.post("/api/auth/logout").expect(204);
  await read().expect(401);
  await request(app).post("/api/auth/refresh").set("Cookie", old).expect(401);
});
