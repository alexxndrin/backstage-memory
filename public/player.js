const songs = [
  ["Cherry Riot", "punk / 164 BPM", "cherry-riot"],
  ["Basement Static", "garage / 138 BPM", "basement-static"],
  ["Broken Signal", "alternative / 118 BPM", "broken-signal"],
  ["Last Train", "guitar / 86 BPM", "last-train"],
  ["Electric Hearts", "electro-rock / 142 BPM", "electric-hearts"],
];
const $ = (s) => document.querySelector(s);
const audio = new Audio();
audio.preload = "none";
let current = 0,
  ctx,
  analyser,
  source,
  musicGain,
  fxGain,
  frequency,
  raf;
let music = 0.35,
  effects = 0.55;
try {
  music = Number(localStorage.getItem("bm-music") ?? 0.35);
  effects = Number(localStorage.getItem("bm-fx") ?? 0.55);
} catch {
  /* Используются настройки по умолчанию */
}
music = Math.min(1, Math.max(0, Number.isFinite(music) ? music : 0.35));
effects = Math.min(1, Math.max(0, Number.isFinite(effects) ? effects : 0.55));
function setup() {
  if (!ctx) {
    ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source = ctx.createMediaElementSource(audio);
    musicGain = ctx.createGain();
    musicGain.gain.value = music;
    fxGain = ctx.createGain();
    fxGain.gain.value = effects * 0.32;
    source.connect(analyser);
    analyser.connect(musicGain);
    musicGain.connect(ctx.destination);
    fxGain.connect(ctx.destination);
    frequency = new Uint8Array(analyser.frequencyBinCount);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}
function label() {
  $("#track-title").textContent = songs[current][0];
  $("#track-genre").textContent = songs[current][1];
  $("#track-number").textContent = String(current + 1).padStart(2, "0") + "/05";
}
function loadTrack(n, play) {
  current = (n + songs.length) % songs.length;
  audio.src = "media/" + songs[current][2] + ".mp3";
  label();
  if (play) start();
}
async function start() {
  try {
    setup();
    if (!audio.getAttribute("src")) loadTrack(current, false);
    await audio.play();
  } catch {
    $("#track-genre").textContent = "Не удалось воспроизвести";
  }
}
function fmt(t) {
  return Number.isFinite(t)
    ? Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0")
    : "0:00";
}
function render() {
  cancelAnimationFrame(raf);
  const playing = !audio.paused;
  $("#player").classList.toggle("playing", playing);
  $("#play-music").textContent = playing ? "II" : "▶︎";
  $("#play-music").setAttribute(
    "aria-label",
    playing ? "Пауза музыки" : "Включить музыку",
  );
  $("#track-time").textContent =
    fmt(audio.currentTime) + " / " + fmt(audio.duration);
  if (Number.isFinite(audio.duration))
    $("#seek").value = String((1000 * audio.currentTime) / audio.duration);
  else $("#seek").value = "0";
  if (analyser && playing) {
    analyser.getByteFrequencyData(frequency);
  }
  const bars = $("#equalizer").children;
  for (let i = 0; i < bars.length; i++) {
    const bin = Math.min(127, Math.floor(2 * Math.pow(1.34, i)));
    bars[i].style.height =
      (playing && frequency ? Math.max(4, (frequency[bin] / 255) * 29) : 4) +
      "px";
  }
  if (playing) raf = requestAnimationFrame(render);
}
audio.addEventListener("play", () => {
  cancelAnimationFrame(raf);
  render();
});
audio.addEventListener("pause", () => {
  cancelAnimationFrame(raf);
  render();
});
audio.addEventListener("ended", () => loadTrack(current + 1, true));
audio.addEventListener("loadedmetadata", render);
audio.addEventListener("seeked", render);
export function initPlayer() {
  label();
  $("#equalizer").innerHTML = Array.from({ length: 15 }, () => "<i></i>").join(
    "",
  );
  $("#music-volume").value = String(music * 100);
  $("#fx-volume").value = String(effects * 100);
  $("#play-music").onclick = () => (audio.paused ? start() : audio.pause());
  $("#prev-track").onclick = () => {
    setup();
    loadTrack(current - 1, true);
  };
  $("#next-track").onclick = () => {
    setup();
    loadTrack(current + 1, true);
  };
  $("#shuffle-track").onclick = () => {
    setup();
    loadTrack(
      current + 1 + Math.floor(Math.random() * (songs.length - 1)),
      true,
    );
  };
  $("#seek").oninput = (e) => {
    if (Number.isFinite(audio.duration))
      audio.currentTime = (Number(e.target.value) / 1000) * audio.duration;
  };
  for (const [id, key] of [
    ["music-volume", "bm-music"],
    ["fx-volume", "bm-fx"],
  ])
    $("#" + id).oninput = (e) => {
      const v = Number(e.target.value) / 100;
      if (id === "music-volume") {
        music = v;
        if (musicGain) musicGain.gain.value = v;
      } else {
        effects = v;
        if (fxGain) fxGain.gain.value = v * 0.32;
      }
      try {
        localStorage.setItem(key, String(v));
      } catch {
        /* Настройки доступны до закрытия страницы */
      }
    };
  $("#sound-settings").onclick = () => {
    $("#audio-settings").hidden = !$("#audio-settings").hidden;
  };
  render();
}
const tones = {
  flip: [330, 520],
  match: [196, 247, 330, 494],
  miss: [120, 82],
  combo: [392, 494, 587, 784],
  warning: [420, 330],
  win: [196, 247, 330, 392, 494, 659],
  lose: [330, 247, 196, 98],
  record: [523, 659, 784, 1047],
};
export function sound(event) {
  if (!effects) return;
  try {
    setup();
    const arr = tones[event];
    if (!arr) return;
    const time = ctx.currentTime;
    arr.forEach((f, i) => {
      const o = ctx.createOscillator(),
        g = ctx.createGain(),
        t = time + i * (event === "flip" ? 0.035 : 0.065),
        d = event === "flip" ? 0.07 : 0.18;
      o.type =
        event === "miss" || event === "lose"
          ? "triangle"
          : event === "flip"
            ? "sine"
            : "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g);
      g.connect(fxGain);
      o.start(t);
      o.stop(t + d + 0.02);
    });
  } catch {
    /* Ошибка воспроизведения не прерывает игру */
  }
}
