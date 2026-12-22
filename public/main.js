const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
let token = "",
  user = null,
  page = "home",
  busy = false,
  timer,
  track = 0;
const audio = new Audio(),
  songs = ["Neon", "Afterhours"];
audio.loop = true;
audio.volume = 0.32;
const items = [
  "guitar",
  "microphone-lines",
  "headphones",
  "compact-disc",
  "music",
  "drum",
  "ticket",
  "heart",
  "bolt",
  "camera",
];
const names = [
  "Гитара",
  "Микрофон",
  "Наушники",
  "Диск",
  "Медиатор",
  "Барабан",
  "Билет",
  "Кольцо",
  "Молния",
  "Камера",
];
const btn = (a, t, c = "") =>
  `<button class="${c}" data-a="${a}">${t}</button>`;
const back = () => btn("levels", "← К уровням", "back");
function note(t) {
  $("aside").textContent = t;
}
async function api(path, body, retry = true) {
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 204) return;
  const out = await res.json();
  if (res.status === 401 && retry && !path.startsWith("auth/")) {
    try {
      token = (await api("auth/refresh", {})).access;
    } catch (e) {
      if (e.status === 401) {
        user = null;
        token = "";
        modal.close();
        draw("login");
      }
      throw e;
    }
    return api(path, body, false);
  }
  if (!res.ok) throw Object.assign(Error(out.error), { status: res.status });
  return out;
}
function popup(content) {
  modal.innerHTML = content;
  if (!modal.open) modal.showModal();
}
function draw(next = page) {
  page = next;
  clearTimeout(timer);
  note("");
  $("#admin").hidden = user?.role !== "admin";
  $("#account").textContent = user ? "★ " + user.login : "Войти ↗︎";
  if (page === "home")
    main.innerHTML = `<section class="hero"><div class="art" role="img" aria-label="Панк-коллаж: музыканты, гитара и концертная сцена"></div><div class="intro"><div class="tape">LIVE HOUSE / 707</div><h1>BACKSTAGE<br><i>MEMORY<span>★</span></i></h1><p>До выхода на сцену — считаные минуты. Найди пары вещей, собери всё для концерта и пройди три уровня.</p><div class="hero-actions">${btn("levels", user?.game?.status === "playing" ? "Продолжить игру ↗" : "Начать игру ↗", "go")}${btn("help", "Как играть", "outline")}</div><div class="hero-bottom"><span>12–20 карточек</span><span>3 этапа концерта</span></div></div><div class="art-label">MEMORY GAME<br>東京 / LIVE 707</div></section>`;
  if (["login", "register"].includes(page)) {
    const reg = page === "register";
    main.innerHTML = `<section class="pass"><div class="pass-hole"></div><form><label class="pass-tag">ALL ACCESS &nbsp; ✦ &nbsp; 707</label><h2>${reg ? "Регистрация" : "Вход"}</h2><label>Логин<input required autocomplete="username" name="login" minlength="3" maxlength="24" placeholder="3–24 буквы, цифры, _ или -"></label><label>Пароль<input required type="password" name="password" minlength="${reg ? 8 : 1}" autocomplete="${reg ? "new" : "current"}-password" placeholder="${reg ? "Минимум 8 символов" : "Ваш пароль"}"></label><button class="go">${reg ? "Создать аккаунт" : "Войти"} ↗︎</button></form>${btn(reg ? "login" : "register", reg ? "Уже есть аккаунт? Войти" : "Создать аккаунт")}<div class="barcode"></div></section>`;
  }
  if (!user) return;
  const g = user.game,
    L = user.levels;
  if (page === "levels")
    main.innerHTML = `<section class="level-page"><h2>Выбери уровень</h2><p class="subline">Три этапа одного концертного вечера. Победа открывает следующий.</p>${g?.status === "playing" ? btn("play", "Продолжить • " + L[g.level].name + " →", "go") : ""}<div class="tickets">${L.map((l, i) => `<button class="ticket" data-a="start${i}" ${i && !user.best[i - 1] ? "disabled" : ""}><label>№ 0${i + 1} / 707</label><div class="ticket-art t${i}"></div><h3>${l.name}</h3><span class="ticket-meta">${l.pairs} пар / ${l.limit} ходов</span><hr>${user.best[i] ? "★ Рекорд " + user.best[i] : i && !user.best[i - 1] ? "Закрыто" : "Играть ↗︎"}<div class="barcode"></div></button>`).join("")}</div></section>`;
  if (page === "play") {
    if (!g) return draw("levels");
    if (g.status !== "playing" && !(g.status === "lost" && g.open.length === 2)) return draw("result");
    main.innerHTML = `<section class="stage"><div class="stats">${btn("pause", "Ⅱ Пауза")}<strong>${L[g.level].name}</strong><span>Ходы <b>${g.moves}/${g.limit}</b></span><span>Пары <b>${g.found.length / 2}/${L[g.level].pairs}</b></span></div><progress aria-label="Найденные пары" value="${g.found.length/2}" max="${L[g.level].pairs}"></progress><div class="board n${g.level}"></div><small>✓ Сохранено &nbsp; • &nbsp; ${["Саундчек", "Гримёрка", "Выход на сцену"][g.level]}</small></section>`;
    grid(g.open.length === 2);
    if (g.open.length === 2) timer = setTimeout(() => g.status === "lost" ? draw("result") : grid(false), 850);
  }
  if (page === "result") {
    const won = g.status === "won";
    main.innerHTML = `<section class="pass result"><label class="pass-tag">${L[g.level].name} / 707</label><h2>${won ? "На сцену!" : "Ходы кончились"}</h2><h3>${g.score} очков</h3>${g.record ? "★ Новый рекорд!" : ""}<p>Ходы ${g.moves} • Пары ${g.found.length / 2}</p>${won && g.level < 2 ? btn("start" + (g.level + 1), "Следующий уровень ↗︎", "go") : ""}${btn("start" + g.level, "Ещё раз", "go")}${back()}<div class="barcode"></div></section>`;
  }
}
function grid(show) {
  const g = user.game;
  $(".board").innerHTML = g.cards
    .map((v, i) => {
      const ok = g.found.includes(i),
        seen = ok || (g.open.includes(i) && (show || g.open.length === 1));
      return `<button data-a="flip${i}" aria-label="${seen ? names[v] : "Карточка " + (i + 1)}" class="card item${seen ? v : ""} ${ok ? "ok" : ""} ${seen ? "seen" : ""}" ${seen || show ? "disabled" : ""}>${seen ? (v === 4 ? '<span aria-hidden="true" class="pick-art">✦</span>' : v === 7 ? '<span aria-hidden="true" class="ring-art"></span>' : '<img alt="" src="media/' + items[v] + '.svg">') + '<span class="item-name">' + names[v] + '</span>' : '<span class="card-star">✦</span><small>BM / 707</small>'}</button>`;
    })
    .join("");
}
async function sync() {
  user = await api("progress");
}
async function move(start, n) {
  const g = user.game;
  const body = {
    id: g?.id ?? null,
    version: g?.version ?? 0,
    ...(start ? { level: n } : { index: n }),
  };
  user = await api(start ? "games" : "flips", body);
  draw("play");
  if (!start && page === "play" && user.game.open.length < 2) {
    const available = [...document.querySelectorAll(".card:not(:disabled)")];
    (
      available.find((b) => Number(b.dataset.a.slice(4)) > n) || available[0]
    )?.focus({ preventScroll: true });
  }
}
async function action(a) {
  if (a === "music") {
    track = (track + 1) % 3;
    audio.pause();
    if (track) {
      audio.src = "media/" + songs[track - 1] + ".mp3";
      await audio.play();
    }
    $("#music").textContent = "♫ " + (songs[track - 1] || "Звук выкл.");
    return;
  }
  if (a === "help")
    return popup(
      "<h2>Правила</h2><p>Открывай по две карточки за ход. Одинаковые останутся на поле. Найди все пары за отведённые ходы, чтобы открыть следующий уровень.</p><p>За победу получишь 100 очков за пару и 10 за каждый оставшийся ход. При поражении — 0. Рейтинг складывается из трёх лучших результатов, по одному за уровень.</p>" +
        btn("close", "Понятно", "go"),
    );
  if (a === "pause")
    return popup("<h2>Пауза</h2>" + btn("close", "Продолжить", "go") + back());
  modal.close();
  if (a === "close") return;
  if (["home", "login", "register"].includes(a)) return draw(a);
  if (!user) return draw("login");
  if (a === "logout") {
    await api("auth/logout", {});
    token = "";
    user = null;
    return draw("home");
  }
  if (a === "profile") {
    await sync();
    const ranks = await api("leaderboard");
    draw("profile");
    main.innerHTML = `<section class="pass wide"><h2 class="username">${user.login}</h2>Победы ${user.wins} / Поражения ${user.losses}<p>${user.levels.map((l, i) => l.name + " • " + user.best[i]).join("<br>")}</p><h3>Топ-20</h3>${ranks.map((r, i) => '<div class="row"><b>' + (i + 1) + ". " + r.login + "</b>" + r.score + "</div>").join("") || "Пока нет побед"}<hr>${back()}${btn("logout", "Выйти")}</section>`;
    return;
  }
  if (a === "admin") {
    const rows = await api("admin/users");
    draw("admin");
    main.innerHTML = `<section class="admin-page"><h2>Управление игроками</h2><p class="subline">Записей в выборке: ${rows.length} (до 200)</p><div class="admin-table"><table><thead><tr><th>Игрок</th><th>Роль</th><th>Победы / поражения</th><th>Рекорды</th><th>Партия</th><th>Действие</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.login}</td><td>${r.role === "admin" ? "Админ" : "Игрок"}</td><td>${r.wins} / ${r.losses}</td><td>${r.best.join(" / ")}</td><td>${r.status ? (["Soundcheck","Backstage","Showtime"][Number(r.level)] || "—") + " / " + ({playing:"В игре",won:"Победа",lost:"Поражение"}[r.status] || "—") : "—"}</td><td>${r.role === "player" ? btn("reset" + r.id,"Сбросить","outline") : "—"}</td></tr>`).join("")}</tbody></table></div>${back()}</section>`;
    return;
  }
  if (/^reset\d+$/.test(a)) return popup("<h2>Сброс прогресса</h2><p>Партия, победы, поражения и рекорды игрока будут удалены. Отменить действие нельзя.</p>" + btn("confirm" + a.slice(5), "Подтвердить", "go") + btn("close", "Отмена"));
  if (/^confirm\d+$/.test(a)) {
    await api("admin/reset", { id: Number(a.slice(7)), confirm: true });
    await action("admin");
    return note("Прогресс сброшен");
  }
  if (a === "levels" || a === "play") {
    await sync();
    return draw(
      a === "levels" && page === "home" && user.game?.status === "playing"
        ? "play"
        : a,
    );
  }
  if (a.startsWith("start") && user.game?.status === "playing")
    return popup(
      "<p>Заменить текущую партию новой?</p>" +
        btn("new" + a.at(-1), "Начать заново", "go") +
        btn("close", "Отмена"),
    );
  if (!/^(flip\d+|start[0-2]|new[0-2])$/.test(a)) return;
  const flip = a.startsWith("flip");
  await move(!flip, Number(a.slice(flip ? 4 : -1)));
}
async function run(fn) {
  if (busy) return;
  busy = true;
  note("");
  try {
    await fn();
  } catch (e) {
    if (e.status === 409 && user) {
      try {
        await sync();
        draw("play");
      } catch {
        /* manual refresh */
      }
    }
    note(
      e.status ? e.message : "Нет связи. Обновите страницу для синхронизации.",
    );
  } finally {
    busy = false;
  }
}
document.onclick = (e) => {
  const b = e.target.closest("[data-a]");
  if (b && !b.disabled) run(() => action(b.dataset.a));
};
document.onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  run(async () => {
    if (page === "register") await api("auth/register", data);
    token = (await api("auth/login", data)).access;
    await sync();
    draw("levels");
  });
};
draw();
run(async () => {
  try {
    token = (await api("auth/refresh", {})).access;
    await sync();
    draw(user.game?.status === "playing" ? "play" : "home");
  } catch (e) {
    if (e.status !== 401) throw e;
  }
});
