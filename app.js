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
import { levels, create, view, pick } from "./game.js";
const secret = process.env.JWT_SECRET;
if (!process.env.DATABASE_URL || !secret || secret.length < 32)
  throw Error("Заполните DATABASE_URL и JWT_SECRET (от 32 символов) в .env");
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await db.query(readFileSync("schema.sql", "utf8"));
const demoEnabled = process.env.DEMO_ADMIN === "true" && process.env.NODE_ENV !== "production";
if (demoEnabled) {
  await db.query(
    "INSERT INTO users(login,password_hash,role,demo_admin) VALUES('admin',$1,'admin',true) ON CONFLICT(login) DO NOTHING",
    [await bcrypt.hash("123", 12)],
  );
}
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
      password.length < 1 ||
      Buffer.byteLength(password) > 72
    )
      return fail(
        res,
        422,
        "Логин 3–24 символа, пароль от 8 символов до 72 байт",
      );
    const name = login.toLowerCase();
    if (req.path.endsWith("register")) {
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
    if (!u || (u.demo_admin && !demoEnabled) || !(await bcrypt.compare(password, u.password_hash)))
      return fail(res, 401, "Неверный логин или пароль");
    const id = randomUUID();
    await db.query(
      "INSERT INTO sessions VALUES($1,$2,now()+interval '7 days',true)",
      [id, u.id],
    );
    issue(res, id, u.id);
  },
);
const valid = "s.id=$1 AND s.user_id=$2 AND s.active AND s.expires>now() AND (NOT u.demo_admin OR $3)";
async function session(p) {
  if (!p) return null;
  return (await db.query("SELECT u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE " + valid,
    [p.jti, p.sub, demoEnabled])).rows[0];
}
api.post(["/auth/refresh", "/auth/logout"], async (req, res) => {
  const p = decode(req.cookies.refresh, "refresh");
  if (req.path.endsWith("logout")) {
    if (p)
      await db.query("UPDATE sessions SET active=false WHERE id=$1", [p.jti]);
    res.clearCookie("refresh", cookie);
    return res.sendStatus(204);
  }
  if (
    !p ||
    !(await session(p))
  )
    return fail(res, 401, "Войдите в аккаунт");
  issue(res, p.jti, p.sub);
});
api.use(async (req, res, next) => {
  const p = decode(req.get("authorization")?.split("Bearer ")[1], "access");
  const active = await session(p);
  if (!active)
    return fail(res, 401, "Войдите в аккаунт");
  req.uid = p.sub;
  req.role = active.role;
  next();
});
function profile({ login, best, wins, losses, game, role }) {
  return { login, role, best, wins, losses, levels, game: game && view(game) };
}
api.get("/progress", async (req, res) =>
  res.json(
    profile(
      (await db.query("SELECT * FROM users WHERE id=$1", [req.uid])).rows[0],
    ),
  ),
);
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
  const rows = (await db.query(
    "SELECT id,login,role,best,wins,losses,game->>'status' AS status,game->>'level' AS level FROM users ORDER BY id LIMIT 200"
  )).rows;
  res.json(rows);
});
api.post("/admin/reset", async (req, res) => {
  if (req.role !== "admin") return fail(res, 403, "Только для администратора");
  const { id, confirm } = req.body;
  if (!Number.isSafeInteger(id) || id < 1 || confirm !== true)
    return fail(res, 422, "Требуется подтверждение сброса");
  const r = await db.query(
    "UPDATE users SET game=NULL,best='{0,0,0}',wins=0,losses=0 WHERE id=$1 AND role='player' RETURNING id", [id]);
  if (!r.rowCount) return fail(res, 404, "Игрок не найден");
  res.json({ id, reset: true });
});
api.post(["/games", "/flips"], async (req, res) => {
  const start = req.path === "/games";
  const { level, index, id, version } = req.body;
  const keys = start ? ["level", "id", "version"] : ["index", "id", "version"];
  if (
    Object.keys(req.body).some((k) => !keys.includes(k)) ||
    !Number.isInteger(start ? level : index) ||
    !Number.isInteger(version) || version < 0 ||
    !(id === null || typeof id === "string") ||
    (start && !levels[level])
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
      if (level > 0 && !u.best[level - 1])
        return fail(res, 403, "Сначала пройдите предыдущий уровень");
      u.game = create(level);
    } else {
      if (!g || !pick(g, index)) return fail(res, 422, "Карточка недоступна");
      if (g.status === "won") {
        g.record = g.score > u.best[g.level];
        u.best[g.level] = Math.max(g.score, u.best[g.level]);
        u.wins++;
      }
      if (g.status === "lost") u.losses++;
    }
    await client.query(
      "UPDATE users SET game=$1,best=$2,wins=$3,losses=$4 WHERE id=$5",
      [u.game, u.best, u.wins, u.losses, req.uid],
    );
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
