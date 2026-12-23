import { initPlayer, sound } from "./player.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
let uncertain = false;
let token = "",
  user = null,
  page = "home",
  busy = false,
  timer,
  mode = "classic",
  queue = [],
  sending = false,
  mismatch = false,
  countdown,
  clockOffset = 0,
  timedOut = false;
const modeNames = {
  classic: "Classic",
  speed: "Speed Run",
  endless: "Endless",
};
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
  $("#notice").textContent = t;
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
  clearInterval(countdown);
  mismatch = false;
  queue = [];
  timedOut = false;
  main.dataset.page = page;
  note("");
  $("#collection-nav").hidden = !user;
  $("#admin").hidden = user?.role !== "admin";
  $("#account").textContent = user ? "★ " + user.login : "Войти >";
  if (page === "home")
    main.innerHTML = `<section class="hero"><div class="art" role="img" aria-label="Панк-коллаж: музыканты, гитара и концертная сцена"></div><div class="intro"><div class="tape">LIVE HOUSE / 707</div><h1>BACKSTAGE<br><i>MEMORY<span>★</span></i></h1><p>До выхода на сцену — считаные минуты. Найди пары вещей, собери всё для концерта и пройди три уровня.</p><div class="hero-actions">${btn("levels", user?.game?.status === "playing" ? "Продолжить игру >" : "Начать игру >", "go")}</div><div class="hero-bottom"><span>12–20 карточек</span><span>3 этапа концерта</span></div></div><div class="art-label">MEMORY GAME<br>東京 / LIVE 707</div></section>`;
  if (["login", "register"].includes(page)) {
    const reg = page === "register";
    main.innerHTML = `<section class="pass"><div class="pass-hole"></div><form><label class="pass-tag">ALL ACCESS &nbsp; ✦ &nbsp; 707</label><h2>${reg ? "Регистрация" : "Вход"}</h2><label>Логин<input required autocomplete="username" name="login" minlength="3" maxlength="24" placeholder="3–24 буквы, цифры, _ или -"></label><label>Пароль<input required type="password" name="password" minlength="8" autocomplete="${reg ? "new" : "current"}-password" placeholder="${reg ? "Минимум 8 символов" : "Ваш пароль"}"></label><button class="go">${reg ? "Создать аккаунт" : "Войти"} ></button></form>${btn(reg ? "login" : "register", reg ? "Уже есть аккаунт? Войти" : "Создать аккаунт")}<div class="barcode"></div></section>`;
  }
  if (!user) return;
  const g = user.game,
    L = user.levels;
  if (page === "levels")
    main.innerHTML = `<section class="level-page"><h2>Выбери режим</h2><div class="mode-tabs">${Object.entries(
      modeNames,
    )
      .map(([m, n]) => btn("mode" + m, n, m === mode ? "selected" : ""))
      .join(
        "",
      )}</div><p class="subline">${{ classic: "Три этапа концерта. Победа открывает следующий.", speed: "Найди пары до истечения времени. Таймер не останавливается.", endless: "Волны становятся сложнее. Продолжай после каждой победы." }[mode]}</p>${g?.status === "playing" ? btn("play", "Продолжить • " + L[g.level].name + " →", "go") : ""}${mode === "endless" && g?.mode === "endless" && g.status === "won" ? btn("advance", "Продолжить • Волна " + (g.wave + 1), "go") : ""}<div class="tickets">${L.filter(
      (l, i) => mode !== "endless" || i === 0,
    )
      .map(
        (l, i) =>
          `<button class="ticket" data-a="start${i}" ${mode === "classic" && i && !user.best[i - 1] ? "disabled" : ""}><label>№ 0${i + 1} / 707</label><div class="ticket-art t${i}"></div><h3>${mode === "endless" ? "Wave 01" : l.name}</h3><span class="ticket-meta">${l.pairs} пар / ${mode === "speed" ? [65, 90, 120][i] + " сек" : l.limit + " ходов"}</span><hr>${mode === "classic" && i && !user.best[i - 1] ? "Закрыто" : mode === "classic" && user.best[i] ? "★ Рекорд " + user.best[i] : mode === "speed" && user.arcade.speed[i] ? "★ Рекорд " + user.arcade.speed[i] : mode === "endless" ? "Лучшая волна: " + user.arcade.endless : "Играть >"}<div class="barcode"></div></button>`,
      )
      .join("")}</div></section>`;
  if (page === "play") {
    if (!g) return draw("levels");
    if (g.status !== "playing") return draw("result");
    mode = g.mode || "classic";
    main.innerHTML = `<section class="stage stage-${g.level}"><div class="stage-top"><span class="live-dot"></span>${modeNames[mode]} / ${mode === "endless" ? "WAVE " + g.wave : L[g.level].name}</div><div class="stats">${btn("pause", "Пауза")}<span>Ходы <b id="moves"></b></span><span>Пары <b id="pairs"></b></span><span id="combo">COMBO ×0</span>${mode === "speed" ? '<span id="clock">--:--</span>' : ""}</div><progress id="pair-progress" aria-label="Найденные пары" max="${L[g.level].pairs}"></progress><div class="board n${g.level}">${g.cards.map((_, i) => `<button data-a="flip${i}" class="card" aria-label="Карточка ${i + 1}"></button>`).join("")}</div><div class="stage-bottom"><span id="save-status">✓ Сохранено</span><strong id="feedback" aria-live="polite"></strong><span>${["Саундчек", "Гримёрка", "Выход на сцену"][g.level]}</span></div></section>`;
    grid(g.open.length === 2);
    if (g.open.length === 2) holdMismatch();
    if (mode === "speed") {
      tick();
      countdown = setInterval(tick, 200);
    }
  }
  if (page === "result") {
    const won = g.status === "won",
      m = g.mode || "classic";
    main.innerHTML = `<section class="pass result ${won ? "victory" : "defeat"}"><label class="pass-tag">${modeNames[m]} / ${L[g.level].name}</label><h2>${won ? "На сцену!" : g.reason === "time" ? "Время вышло" : "Ходы кончились"}</h2><h3>${g.score} очков</h3>${g.record ? '<strong class="stamp">НОВЫЙ РЕКОРД</strong>' : ""}<p>Ходы ${g.moves} • Пары ${g.found.length / 2} • Комбо ×${g.maxCombo || 0}</p>${won && m === "endless" ? btn("advance", "Следующая волна >", "go") : won && m === "classic" && g.level < 2 ? btn("start" + (g.level + 1), "Следующий уровень >", "go") : ""}${btn("start" + (m === "endless" ? 0 : g.level), "Ещё раз", "go")}${back()}<div class="barcode"></div></section>`;
  }
  if (page === "collection") {
    const a = user.arcade;
    const achievements = [
      [
        "FIRST GIG",
        "Первая победа",
        user.wins + a.speedWins + a.endlessWins > 0,
      ],
      ["HEADLINER", "Все классические уровни", user.best.every(Boolean)],
      ["QUICK HANDS", "Победа в Speed Run", a.speedWins > 0],
      ["TOUR MASTER", "Три волны Endless", a.endless >= 3],
      ["ON FIRE", "Комбо ×3", a.combo >= 3],
      ["FULL KIT", "Все 10 предметов", a.collection.length === 10],
    ];
    main.innerHTML = `<section class="level-page"><h2>Коллекция</h2><p class="subline">Найдено ${a.collection.length}/10 предметов. Прогресс сохраняется после каждой пары.</p><div class="collect-grid">${names.map((n, i) => `<div class="collect-item ${a.collection.includes(i) ? "" : "locked"}">${a.collection.includes(i) ? face(i) : '<span class="card-star">?</span>'}<b>${a.collection.includes(i) ? n : "Закрыто"}</b></div>`).join("")}</div><h2>Достижения</h2><div class="achievement-grid">${achievements.map(([n, d, ok]) => `<div class="achievement ${ok ? "earned" : ""}"><strong>${ok ? "✓" : "○"} ${n}</strong><small>${d}</small></div>`).join("")}</div>${back()}</section>`;
  }
}
function face(v) {
  return (
    (v === 4
      ? '<span aria-hidden="true" class="pick-art">✦</span>'
      : v === 7
        ? '<span aria-hidden="true" class="ring-art"></span>'
        : '<img alt="" src="media/' + items[v] + '.svg">') +
    '<span class="item-name">' +
    names[v] +
    "</span>"
  );
}
function grid(show = false) {
  const g = user.game;
  const board = $(".board");
  if (!board) return;
  $("#moves").textContent = g.moves + "/" + g.limit;
  $("#pairs").textContent = g.found.length / 2 + "/" + g.cards.length / 2;
  $("#combo").textContent = "COMBO ×" + (g.combo || 0);
  $("#pair-progress").value = g.found.length / 2;
  $("#moves").parentElement.classList.toggle("warning", g.limit - g.moves <= 3);
  [...board.children].forEach((b, i) => {
    const ok = g.found.includes(i),
      seen = ok || (g.open.includes(i) && (show || g.open.length === 1)),
      pending = queue.includes(i);
    const v = g.cards[i];
    const key = seen ? "face" + v : "back";
    if (b.dataset.face !== key) {
      b.innerHTML = seen
        ? face(v)
        : '<span class="card-star">✦</span><small>BM / 707</small>';
      b.dataset.face = key;
      if (seen) {
        b.classList.remove("new-face");
        void b.offsetWidth;
        b.classList.add("new-face");
      } else b.classList.remove("new-face");
    }
    b.className =
      "card " +
      (seen ? "seen item" + v : "") +
      (ok ? " ok" : "") +
      (pending ? " pending" : "") +
      (b.classList.contains("new-face") ? " new-face" : "");
    b.disabled = seen || mismatch || g.status !== "playing";
    b.setAttribute("aria-label", seen ? names[v] : "Карточка " + (i + 1));
  });
  $("#save-status").textContent = sending
    ? "Сохранение…"
    : uncertain
      ? "Нет подтверждения"
      : "✓ Сохранено";
}
function feedback(t, kind) {
  const f = $("#feedback");
  if (f) {
    f.textContent = t;
    f.className = kind;
  }
}
function finish() {
  if (modal.open) modal.close();
  const g = user.game;
  sound(g.status === "won" ? (g.record ? "record" : "win") : "lose");
  draw("result");
}
function holdMismatch() {
  mismatch = true;
  grid(true);
  feedback("MISMATCH", "miss");
  timer = setTimeout(() => {
    mismatch = false;
    if (user.game.status !== "playing") finish();
    else {
      grid();
      feedback("", "");
    }
  }, 500);
}
function tick() {
  const g = user?.game;
  if (!g || page !== "play" || g.mode !== "speed") return;
  const seconds = Math.max(
    0,
    Math.ceil((g.deadline - Date.now() - clockOffset) / 1000),
  );
  $("#clock").textContent =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  if (seconds <= 10) $("#clock").classList.add("warning");
  if (!seconds && !sending && !busy && !timedOut && navigator.onLine) {
    timedOut = true;
    run(async () => {
      try {
        await sync();
        if (!user.game || user.game.id !== g.id) draw("play");
        else if (user.game.status !== "playing") finish();
      } finally {
        timedOut = false;
      }
    });
  }
}
function acceptFlip(i) {
  const g = user?.game;
  if (
    page !== "play" ||
    !g ||
    g.status !== "playing" ||
    mismatch ||
    busy ||
    g.found.includes(i) ||
    queue.includes(i) ||
    (g.open.length === 1 && g.open[0] === i)
  )
    return;
  const capacity = g.open.length === 1 ? 1 : 2;
  if (queue.length >= capacity) return;
  queue.push(i);
  sound("flip");
  grid();
  drain();
}
async function drain() {
  if (sending) return;
  sending = true;
  grid();
  try {
    while (queue.length && page === "play") {
      const i = queue[0],
        old = user.game;
      const next = await api("flips", {
        id: old.id,
        version: old.version,
        index: i,
      });
      note("");
      uncertain = false;
      user = next;
      clockOffset = next.serverNow - Date.now();
      queue.shift();
      const g = user.game,
        matched = g.found.length > old.found.length;
      if (matched) {
        sound(g.combo >= 2 ? "combo" : "match");
        feedback(g.combo >= 2 ? "COMBO ×" + g.combo : "MATCH!", "match");
      } else if (g.open.length === 2) {
        sound("miss");
        queue = [];
        holdMismatch();
        break;
      }
      if (g.status !== "playing") {
        queue = [];
        finish();
        break;
      }
      if (g.limit - g.moves === 3 && g.moves !== old.moves) sound("warning");
      grid();
    }
  } catch (e) {
    queue = [];
    uncertain = true;
    if (user)
      try {
        await sync();
        draw("play");
      } catch {
        /* Повторная синхронизация при следующем действии */
      }
    note(
      e.status ? e.message : "Связь потеряна. Повтори ход или обнови страницу.",
    );
  } finally {
    sending = false;
    if (page === "play") grid(mismatch);
  }
}

async function sync() {
  user = await api("progress");
  uncertain = false;
  clockOffset = user.serverNow - Date.now();
}
async function startGame(n, advance = false) {
  const g = user.game;
  user = await api("games", {
    id: g?.id ?? null,
    version: g?.version ?? 0,
    level: n,
    mode,
    advance,
  });
  uncertain = false;
  clockOffset = user.serverNow - Date.now();
  draw("play");
}
async function action(a) {
  if (a === "help")
    return popup(
      "<h2>Правила</h2><p>Открывай по две карточки за ход. Одинаковые останутся на поле. Найди все пары за отведённые ходы, чтобы открыть следующий уровень.</p><p>За победу получишь 100 очков за пару и 10 за каждый оставшийся ход. При поражении — 0. Рейтинг Classic складывается из трёх лучших результатов. Speed Run: время учитывается сервером, даже на паузе; бонус 5 очков за оставшуюся секунду. Endless: проходи волны, лимит ходов уменьшается каждые три волны. Комбо и коллекция сохраняются автоматически.</p>" +
        btn("close", "Понятно", "go"),
    );
  if (a === "pause")
    return popup(
      "<h2>Пауза</h2>" +
        (user.game?.mode === "speed" ? "<p>Таймер продолжает идти.</p>" : "") +
        btn("close", "Продолжить", "go") +
        back(),
    );
  modal.close();
  if (a === "close") return;
  if (["home", "login", "register"].includes(a)) return draw(a);
  if (!user) return draw("login");
  if (a === "collection") {
    await sync();
    return draw("collection");
  }
  if (a.startsWith("mode") && modeNames[a.slice(4)]) {
    mode = a.slice(4);
    return draw("levels");
  }
  if (a === "advance") {
    mode = "endless";
    return startGame(user.game.wave % 3, true);
  }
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
    main.innerHTML = `<section class="pass wide"><h2 class="username">${user.login}</h2>Classic · Победы ${user.wins} / Поражения ${user.losses}<p>${user.levels.map((l, i) => l.name + " • " + user.best[i]).join("<br>")}</p><p>Speed Run · победы ${user.arcade.speedWins}<br>Рекорды: ${user.arcade.speed.join(" / ")}<br>Endless: волна ${user.arcade.endless}<br>Поражения вне Classic: ${user.arcade.extraLosses}<br>Лучшее комбо: ×${user.arcade.combo}</p>${btn("collection", "Коллекция и достижения", "outline")}<h3>Топ-20 Classic</h3>${ranks.map((r, i) => '<div class="row"><b>' + (i + 1) + ". " + r.login + "</b>" + r.score + "</div>").join("") || "Пока нет побед"}<hr>${back()}${btn("logout", "Выйти")}</section>`;
    return;
  }
  if (a === "admin") {
    const rows = await api("admin/users");
    draw("admin");
    main.innerHTML = `<section class="admin-page"><h2>Управление игроками</h2><p class="subline">Записей в выборке: ${rows.length} (до 200)</p><div class="admin-table"><table><thead><tr><th>Игрок</th><th>Роль</th><th>Победы / поражения</th><th>Рекорды</th><th>Партия</th><th>Действие</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.login}</td><td>${r.role === "admin" ? "Админ" : "Игрок"}</td><td>${r.wins} / ${r.losses}</td><td>${r.best.join(" / ")}</td><td>${r.status ? (["Soundcheck", "Backstage", "Showtime"][Number(r.level)] || "—") + " / " + ({ playing: "В игре", won: "Победа", lost: "Поражение" }[r.status] || "—") : "—"}</td><td>${r.role === "player" ? btn("reset" + r.id, "Сбросить", "outline") : "—"}</td></tr>`).join("")}</tbody></table></div>${back()}</section>`;
    return;
  }
  if (/^reset\d+$/.test(a))
    return popup(
      "<h2>Сброс прогресса</h2><p>Партия, победы, поражения и рекорды игрока будут удалены. Отменить действие нельзя.</p>" +
        btn("confirm" + a.slice(5), "Подтвердить", "go") +
        btn("close", "Отмена"),
    );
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
  if (!/^(start[0-2]|new[0-2])$/.test(a)) return;
  await startGame(Number(a.at(-1)));
}
async function run(fn) {
  if (busy || sending) return;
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
        /* Состояние можно обновить вручную */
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
  if (b && !b.disabled) {
    if (b.dataset.a.startsWith("flip"))
      acceptFlip(Number(b.dataset.a.slice(4)));
    else run(() => action(b.dataset.a));
  }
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
window.addEventListener("online", () => {
  if (page === "play" && !sending && !busy)
    run(async () => {
      await sync();
      draw("play");
    });
});
initPlayer();
setTimeout(() => $("#splash").remove(), 650);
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
