import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { levels, create, view, pick, expire, modes } from "./game.js";
const secret = process.env.JWT_SECRET;
if (!process.env.DATABASE_URL || !secret || secret.length < 32)
  throw Error("Заполните DATABASE_URL и JWT_SECRET (от 32 символов) в .env");
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await db.query(readFileSync("schema.sql", "utf8"));
export const app = express();
app.use(
  helmet({
    strictTransportSecurity: process.env.HTTPS === "true" ? undefined : false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }),
  express.json({ limit: "8kb" }),
  cookies(),
  express.static("public"),
);
const api = express.Router();
app.use("/api", api);
const fail = (res, status, error) => res.status(status).json({ error });
const cookie = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.HTTPS === "true",
  path: "/api/auth",
};
function issue(res, id, user) {
  const token = (kind, expiresIn) =>
    jwt.sign({ kind, sub: String(user), jti: id }, secret, { expiresIn });
  res.cookie("refresh", token("refresh", "7d"), {
    ...cookie,
    maxAge: 604800000,
  });
  res.json({ access: token("access", "10m") });
}
function decode(token, kind) {
  try {
    const p = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (p.kind === kind) return p;
  } catch {
    return null;
  }
}
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  const path = req.path.toLowerCase().replace(/\/$/, "");
  const allowed = ["/progress", "/leaderboard", "/admin/users"].includes(path)
    ? ["GET", "HEAD"]
    : [
          "/auth/login",
          "/auth/register",
          "/auth/refresh",
          "/auth/logout",
          "/games",
          "/flips",
          "/admin/reset",
        ].includes(path)
      ? ["POST"]
      : null;
  if (allowed && !allowed.includes(req.method)) {
    res.set("Allow", allowed.join(", "));
    return fail(res, 405, "Метод не поддерживается");
  }
  if (req.get("sec-fetch-site") === "cross-site")
    return fail(res, 403, "Чужой источник");
  if (
    req.body === null ||
    Array.isArray(req.body) ||
    typeof req.body !== "object"
  )
    req.body = {};
  next();
});
api.post(
  ["/auth/register", "/auth/login"],
  rateLimit({
    windowMs: 60000,
    limit: 30,
    message: { error: "Повторите через минуту" },
  }),
  async (req, res) => {
    const { login, password } = req.body;
    if (
      typeof login !== "string" ||
      !/^[a-zа-яё0-9_-]{3,24}$/i.test(login) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password) > 72
    )
      return fail(
        res,
        422,
        "Логин 3–24 символа, пароль от 8 символов до 72 байт",
      );
    const name = login.toLowerCase();
    if (/register\/?$/i.test(req.path)) {
      if (name === "admin") return fail(res, 409, "Логин зарезервирован");
      if (password.length < 8) return fail(res, 422, "Пароль от 8 символов");
      const r = await db.query(
        "INSERT INTO users(login,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",
        [name, await bcrypt.hash(password, 10)],
      );
      return r.rowCount
        ? res.status(201).json({ login: name })
        : fail(res, 409, "Логин занят");
    }
    const u = (await db.query("SELECT * FROM users WHERE login=$1", [name]))
      .rows[0];
    if (
      !u ||
      u.demo_admin ||
      !(await bcrypt.compare(password, u.password_hash))
    )
      return fail(res, 401, "Неверный логин или пароль");
    const id = randomUUID();
    await db.query(
      "INSERT INTO sessions VALUES($1,$2,now()+interval '7 days',true)",
      [id, u.id],
    );
    issue(res, id, u.id);
  },
);
const valid =
  "s.id=$1 AND s.user_id=$2 AND s.active AND s.expires>now() AND NOT u.demo_admin";
async function session(p) {
  if (!p) return null;
  return (
    await db.query(
      "SELECT u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE " +
        valid,
      [p.jti, p.sub],
    )
  ).rows[0];
}
api.post(["/auth/refresh", "/auth/logout"], async (req, res) => {
  const p = decode(req.cookies.refresh, "refresh");
  if (/logout\/?$/i.test(req.path)) {
    if (p)
      await db.query("UPDATE sessions SET active=false WHERE id=$1", [p.jti]);
    res.clearCookie("refresh", cookie);
    return res.sendStatus(204);
  }
  if (!p || !(await session(p))) return fail(res, 401, "Войдите в аккаунт");
  issue(res, p.jti, p.sub);
});
api.use(async (req, res, next) => {
  const p = decode(req.get("authorization")?.split("Bearer ")[1], "access");
  const active = await session(p);
  if (!active) return fail(res, 401, "Войдите в аккаунт");
  req.uid = p.sub;
  req.role = active.role;
  next();
});
function arcadeStats(u) {
  const a = u.arcade || {};
  const oldItems = u.best.flatMap((score, i) =>
    score ? Array.from({ length: levels[i].pairs }, (_, n) => n) : [],
  );
  return {
    speed: a.speed || [0, 0, 0],
    endless: a.endless || 0,
    combo: a.combo || 0,
    collection: [...new Set([...oldItems, ...(a.collection || [])])].sort(
      (a, b) => a - b,
    ),
    speedWins: a.speedWins || 0,
    endlessWins: a.endlessWins || 0,
    extraLosses: a.extraLosses || 0,
  };
}
function profile(u) {
  const { login, best, wins, losses, game, role } = u;
  return {
    login,
    role,
    best,
    wins,
    losses,
    levels,
    arcade: arcadeStats(u),
    serverNow: Date.now(),
    game: game && view(game),
  };
}
function settle(u) {
  const g = u.game,
    a = arcadeStats(u);
  a.combo = Math.max(a.combo, g.maxCombo || 0);
  a.collection = [
    ...new Set([...a.collection, ...g.found.map((i) => g.cards[i])]),
  ].sort((a, b) => a - b);
  if (g.status === "won") {
    if (g.mode === "speed") {
      g.record = g.score > a.speed[g.level];
      a.speed[g.level] = Math.max(a.speed[g.level], g.score);
      a.speedWins++;
    } else if (g.mode === "endless") {
      g.record = g.wave > a.endless;
      a.endless = Math.max(a.endless, g.wave);
      a.endlessWins++;
    } else {
      g.record = g.score > u.best[g.level];
      u.best[g.level] = Math.max(u.best[g.level], g.score);
      u.wins++;
    }
  } else if (g.status === "lost") {
    if (g.mode && g.mode !== "classic") a.extraLosses++;
    else u.losses++;
  }
  u.arcade = a;
}
async function save(client, u) {
  await client.query(
    "UPDATE users SET game=$1,best=$2,wins=$3,losses=$4,arcade=$5 WHERE id=$6",
    [u.game, u.best, u.wins, u.losses, u.arcade, u.id],
  );
}
api.get("/progress", async (req, res) => {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const u = (
      await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [req.uid])
    ).rows[0];
    if (expire(u.game)) {
      settle(u);
      await save(c, u);
    }
    await c.query("COMMIT");
    res.json(profile(u));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
});
api.get("/leaderboard", async (req, res) =>
  res.json(
    (
      await db.query(
        "SELECT login,best[1]+best[2]+best[3] AS score FROM users WHERE wins>0 ORDER BY score DESC,login LIMIT 20",
      )
    ).rows,
  ),
);
api.get("/admin/users", async (req, res) => {
  if (req.role !== "admin") return fail(res, 403, "Только для администратора");
  const rows = (
    await db.query(
      "SELECT id,login,role,best,wins,losses,game->>'status' AS status,game->>'level' AS level FROM users ORDER BY id LIMIT 200",
    )
  ).rows;
  res.json(rows);
});
api.post("/admin/reset", async (req, res) => {
  if (req.role !== "admin") return fail(res, 403, "Только для администратора");
  const { id, confirm } = req.body;
  if (!Number.isSafeInteger(id) || id < 1 || confirm !== true)
    return fail(res, 422, "Требуется подтверждение сброса");
  const r = await db.query(
    "UPDATE users SET game=NULL,best='{0,0,0}',wins=0,losses=0,arcade='{}' WHERE id=$1 AND role='player' RETURNING id",
    [id],
  );
  if (!r.rowCount) return fail(res, 404, "Игрок не найден");
  res.json({ id, reset: true });
});
api.post(["/games", "/flips"], async (req, res) => {
  const start = /^\/games\/?$/i.test(req.path);
  const {
    level,
    index,
    id,
    version,
    mode = "classic",
    advance = false,
  } = req.body;
  const keys = start
    ? ["level", "id", "version", "mode", "advance"]
    : ["index", "id", "version"];
  if (
    Object.keys(req.body).some((k) => !keys.includes(k)) ||
    !Number.isInteger(start ? level : index) ||
    !Number.isInteger(version) ||
    version < 0 ||
    !(id === null || typeof id === "string") ||
    (start &&
      (!levels[level] || !modes.includes(mode) || typeof advance !== "boolean"))
  )
    return fail(res, 422, "Некорректные данные хода");
  const client = await db.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    const u = (
      await client.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
        req.uid,
      ])
    ).rows[0];
    const g = u.game;
    if (
      (g?.id ?? null) !== (id ?? null) ||
      (g?.version ?? 0) !== (version ?? 0)
    )
      return fail(res, 409, "Партия изменилась. Обновите данные");
    if (start) {
      if (expire(g)) settle(u);
      if (mode === "classic" && level > 0 && !u.best[level - 1])
        return fail(res, 403, "Сначала пройдите предыдущий уровень");
      if (
        advance &&
        (mode !== "endless" ||
          g?.mode !== "endless" ||
          g.status !== "won" ||
          level !== g.wave % 3)
      )
        return fail(res, 422, "Сначала закончи предыдущую волну");
      if (mode === "endless" && !advance && level !== 0)
        return fail(res, 422, "Начни с первой волны");
      u.game = create(level, mode, advance ? g.wave + 1 : 1);
    } else {
      if (!g || !pick(g, index)) return fail(res, 422, "Карточка недоступна");
      settle(u);
    }
    await save(client, u);
    await client.query("COMMIT");
    committed = true;
    res.status(start ? 201 : 200).json(profile(u));
  } finally {
    if (!committed) await client.query("ROLLBACK");
    client.release();
  }
});
api.use((req, res) => fail(res, 404, "Маршрут не найден"));
app.use((err, req, res, next) => {
  if (err.status) return fail(res, err.status, "Проверьте запрос");
  console.error(err.message);
  fail(res, 500, "Ошибка сервера");
});
