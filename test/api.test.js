import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, db } from "../app.js";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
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
  await post("games", { level: 1, id: null, version: 0 }).expect(403);
  const { game } = (
    await post("games", { level: 0, id: null, version: 0 }).expect(201)
  ).body;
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
  const top = (
    await agent.get("/api/leaderboard").set("Authorization", auth).expect(200)
  ).body;
  assert.ok(
    top.some((r) => r.login === data.login && r.score === state.score) ||
      (top.length === 20 && top.at(-1).score >= state.score),
  );
  await agent.post("/api/auth/logout").expect(204);
  await read().expect(401);
  await request(app).post("/api/auth/refresh").set("Cookie", old).expect(401);
});

test("валидация, подмена JWT и права игрока", async () => {
  await agent
    .post("/api/auth/register")
    .send({ login: "admin", password: "12345678" })
    .expect(409);
  await agent
    .post("/api/auth/register")
    .send({ login: "ab", password: "12345678" })
    .expect(422);
  await agent
    .post("/api/auth/login")
    .send({ ...data, password: "wrongpass" })
    .expect(401);
  const a = (await agent.post("/api/auth/login").send(data).expect(200)).body
    .access;
  await agent
    .get("/api/admin/users")
    .set("Authorization", "Bearer " + a)
    .expect(403);
  await agent
    .post("/api/admin/reset")
    .set("Authorization", "Bearer " + a)
    .send({ id: 1, confirm: true })
    .expect(403);
  await agent
    .get("/api/progress")
    .set("Authorization", "Bearer " + a.slice(0, -8) + "invalid!")
    .expect(401);
  await agent
    .post("/api/games")
    .set("Authorization", "Bearer " + a)
    .send({ level: 0 })
    .expect(422);
  const claims = jwt.decode(a);
  const expired = jwt.sign(
    { kind: "access", sub: claims.sub, jti: claims.jti },
    process.env.JWT_SECRET,
    { expiresIn: -1 },
  );
  await agent
    .get("/api/progress")
    .set("Authorization", "Bearer " + expired)
    .expect(401);
  await agent
    .post("/api/auth/login")
    .send({ login: "x' OR 1=1 --", password: "12345678" })
    .expect(422);
  await agent
    .post("/api/auth/register")
    .send({ login: "<script>", password: "12345678" })
    .expect(422);
  await agent
    .post("/api/auth/login")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  await agent
    .get("/api/unknown")
    .set("Authorization", "Bearer " + a)
    .expect(404);
  await agent
    .post("/api/auth/login")
    .set("sec-fetch-site", "cross-site")
    .send(data)
    .expect(403);
});
test("роль администратора и сброс только тестового игрока", async () => {
  const admin = request.agent(app);
  const creds = {
    login: "adm" + randomBytes(6).toString("hex"),
    password: randomBytes(12).toString("hex"),
  };
  await admin.post("/api/auth/register").send(creds).expect(201);
  try {
    const id = (
      await db.query(
        "UPDATE users SET role='admin' WHERE login=$1 RETURNING id",
        [creds.login],
      )
    ).rows[0].id;
    const target = (
      await db.query("SELECT id FROM users WHERE login=$1", [data.login])
    ).rows[0].id;
    const header =
      "Bearer " +
      (await admin.post("/api/auth/login").send(creds).expect(200)).body.access;
    const rows = (
      await admin
        .get("/api/admin/users")
        .set("Authorization", header)
        .expect(200)
    ).body;
    assert.ok(rows.every((r) => !("password_hash" in r) && !("game" in r)));
    const reset = (id, confirm) =>
      admin
        .post("/api/admin/reset")
        .set("Authorization", header)
        .send({ id, confirm });
    await reset(target, false).expect(422);
    await reset(id, true).expect(404);
    await reset(target, true).expect(200);
    assert.equal(
      (await db.query("SELECT game FROM users WHERE id=$1", [target])).rows[0]
        .game,
      null,
    );
  } finally {
    await db.query("DELETE FROM users WHERE login=$1", [creds.login]);
  }
});
test("Speed Run, Endless, коллекция, сохранение и защита волн", async () => {
  const a = (await agent.post("/api/auth/login").send(data).expect(200)).body
    .access;
  const header = "Bearer " + a;
  const post = (path, b) =>
    agent
      .post("/api/" + path)
      .set("Authorization", header)
      .send(b);
  const read = () =>
    agent.get("/api/progress").set("Authorization", header).expect(200);
  let u = (await read()).body;
  const start = (level, mode, advance = false) =>
    post("games", {
      level,
      mode,
      advance,
      id: u.game?.id ?? null,
      version: u.game?.version ?? 0,
    });
  await start(0, "unknown").expect(422);
  await start(1, "endless").expect(422);
  u = (await start(0, "speed").expect(201)).body;
  assert.equal(u.game.mode, "speed");
  assert.ok(u.game.deadline > u.serverNow);
  await db.query(
    "UPDATE users SET game=jsonb_set(game,'{deadline}',to_jsonb(1)) WHERE login=$1",
    [data.login],
  );
  u = (await read()).body;
  assert.equal(u.game.status, "lost");
  assert.equal(u.game.reason, "time");
  assert.equal(u.arcade.extraLosses, 1);
  assert.equal((await read()).body.arcade.extraLosses, 1);
  u = (await start(0, "endless").expect(201)).body;
  await start(1, "endless", true).expect(422);
  const cards = (
    await db.query("SELECT game FROM users WHERE login=$1", [data.login])
  ).rows[0].game.cards;
  for (const value of new Set(cards)) {
    for (const index of [cards.indexOf(value), cards.lastIndexOf(value)]) {
      u = (
        await post("flips", {
          id: u.game.id,
          version: u.game.version,
          index,
        }).expect(200)
      ).body;
    }
  }
  assert.equal(u.game.status, "won");
  assert.equal(u.arcade.endless, 1);
  assert.equal(u.arcade.collection.length, 6);
  assert.equal(u.arcade.combo, 6);
  assert.deepEqual((await read()).body.arcade, u.arcade);
  await start(2, "endless", true).expect(422);
  u = (await start(1, "endless", true).expect(201)).body;
  assert.equal(u.game.wave, 2);
  assert.equal(u.game.level, 1);
});

test("Изоляция двух игроков, HTTP-методы и завершающий слеш", async () => {
  const second = { ...data, login: "p" + data.login };
  try {
    await agent.post("/api/auth/register/").send(second).expect(201);
    const auth =
      "Bearer " +
      (await agent.post("/api/auth/login").send(second)).body.access;
    const foreign = (
      await db.query("SELECT game FROM users WHERE login=$1", [data.login])
    ).rows[0].game;
    await agent
      .post("/api/progress")
      .set("Authorization", auth)
      .expect("Allow", "GET, HEAD")
      .expect(405);
    await agent
      .post("/api/flips")
      .set("Authorization", auth)
      .send({ id: foreign.id, index: 0, version: foreign.version })
      .expect(409);
    await agent
      .post("/api/games/")
      .set("Authorization", auth)
      .send({ id: null, level: 0, version: 0 })
      .expect(201);
    await agent.post("/api/auth/logout/").expect(204);
    await agent.get("/api/progress").set("Authorization", auth).expect(401);
  } finally {
    await db.query("DELETE FROM users WHERE login=$1", [second.login]);
  }
});
