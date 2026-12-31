// СЛЕД-7 • версия 4.0 • основной скрипт проекта Construct 3
//
// Архитектура:
//   ES_Main — инициализация игровых сцен, анимация движения, подсказки,
//             переключение «Эхо», нагрев/охлаждение и синхронизация окна.
//   main.js — управление, осмотр, расследование, допрос, выводы и концовки,
//             журнал, трафик, переходы, меню, звук и оформление.
//   files/Intro_dialogues.json — основной сценарий вступления;
//             INTRO_FALLBACK — его резервная копия.
//
// Как читать код:
//   runtime / rt — интерфейс работающей игры Construct; gv — globalVars.
//   Layout — сцена; instance — экземпляр объекта; Sprite — тип изображения.
//   tick — игровой кадр; dt — прошедшее игровое время в секундах.
//   tick2 — второй этап кадра, после выполнения листа событий.
//   opacity: 0 — скрыто, 1 — непрозрачно; timeScale: 0 — игровое время остановлено.
//   let — изменяемая переменная; const — неизменяемая привязка (объект может меняться).
//   function — функция; if/else — условие; for — цикл; return — выход из функции.
//   ?. — безопасное обращение к свойству; ?? — значение при null/undefined.
//
// Навигация: поиск по заголовкам разделов (Ctrl+F).
// Важно: имена сцен, типов объектов, тегов, UID и глобальных переменных
// связаны с визуальной частью проекта. Менять их следует согласованно.

// 01. ЗВУКОВЫЕ УСТРОЙСТВА И СОСТОЯНИЕ ЭФФЕКТОВ
// Общий AudioContext, каналы, таймеры и предыдущие значения игровых показателей.
let audioCtx = null;
let rainGain = null;
let rainFilter = null;
// Музыкальный таймер, номер текущей ноты и активная композиция.
let musicInterval = null;
let musicStep = 0;
let activeMusicTrack = "";
// Фильтр приглушает музыку в режиме памяти и на паузе; усилитель позволяет плавно сменить композицию.
let musicFilter = null;
let musicTrackGain = null;
let musicCutoff = 18000;
let currentLayout = "";
let lastClues = 0;
let lastThoughts = 0;
let lastSolved = 0;
let lastMode = "Normal";
let lastHeat = 0;
let stepTimer = 0;
let warnTimer = 0;

// Переменные для затемнения и надписи с названием локации, которые рисуются поверх игры средствами браузера.
let fadeEl = null;
let bannerEl = null;
let bannerTimer = null;
let crtEl = null;
const twCut = { full: "", shown: "", pos: 0, active: false, voiceTimer: 0, speaker: "" };

// Список названий игровых локаций: слева внутреннее имя Layout, справа заголовок и подзаголовок, видимые игроку.
const LOCATION_TITLES = {
    Street: ["УЛИЦА НОВО-КИТЕЖА", "ПОЛИЦИЯ // ПЕРЕХОД К СЕКТОРУ 4"],
    Police: ["ОФИС ПОЛИЦИИ", "ШТАБ РАССЛЕДОВАНИЯ // СЕКТОР УПРАВЛЕНИЯ"],
    Interrogation: ["ДОПРОСНАЯ", "КАМЕРА №2 // ЗАДЕРЖАННЫЙ СВЯЗНОЙ AEGIS"],
    CrimeScene: ["СЕКТОР 4", "ДОЖДЛИВЫЙ ДВОР // МЕСТО ПОКУШЕНИЯ (02:15)"],
    RoofAccess: ["КРЫША СЕКТОРА 4", "СПУТНИКОВЫЙ РЕТРАНСЛЯТОР // ЗОНА ПЕРЕХВАТА"],
    CyberBar: ["КЛУБ «НЕОН-9»", "ТАНЦПОЛ И БАР // ПОСЛЕДНИЙ СЛЕД КУРЬЕРА"]
};

// Имя записи в памяти браузера для открытых концовок. Это не сохранение всего прохождения.
const ENDING_STORAGE_KEY = "sled7_endings_release_v4_0_release_348eec7633ca";

// Два независимых состояния печатающегося текста: обычный диалог и текст доски/допроса. full — полная реплика, shown — уже показанная часть, pos — позиция, active — идёт ли печать.
const twMain = { full: "", shown: "", pos: 0, active: false, voiceTimer: 0 };
const twBoard = { full: "", shown: "", pos: 0, active: false, voiceTimer: 0 };

// Подготовить звуковой движок браузера при первом взаимодействии игрока. Если звук заблокирован браузером, попытаться возобновить его.
function ensureAudio() {
    try {
        if (!audioCtx) {
            const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
            if (!AC) return null;
            audioCtx = new AC();
            initRainNode();
            const name = currentLayout;
            currentLayout = "";
            updateSceneAmbience(name);
        }
        if (audioCtx.state === "suspended") {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    } catch {
        return null;
    }
}

// Создать непрерывный звук дождя из случайных значений, без отдельного аудиофайла.
function initRainNode() {
    try {
        const sr = audioCtx.sampleRate;
        const len = sr * 2;
        const buf = audioCtx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        // Смешиваем шум с его сглаженными копиями, чтобы он звучал менее резко.
        for (let i = 0; i < len; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + w * 0.029;
            b1 = 0.985 * b1 + w * 0.032;
            b2 = 0.950 * b2 + w * 0.048;
            data[i] = (b0 + b1 + b2 + w * 0.14) * 0.45;
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        // Фильтр оставляет нужную часть звуковых частот, а регулятор rainGain управляет громкостью дождя.
        rainFilter = audioCtx.createBiquadFilter();
        rainFilter.type = "bandpass";
        rainFilter.frequency.value = 1100;
        rainFilter.Q.value = 0.7;

        rainGain = audioCtx.createGain();
        rainGain.gain.value = 0.0;

        src.connect(rainFilter);
        rainFilter.connect(rainGain);
        rainGain.connect(audioOutput(2));
        src.start();
    } catch {}
}

// Проиграть короткий синтезированный тон. freqStart/freqEnd — начальная/конечная частота, duration — секунды, type — форма волны, vol — громкость, delay — задержка старта.
function playTone(freqStart, freqEnd, duration, type = "triangle", vol = 0.12, delay = 0, bus = "sfx") {
    const ctx = ensureAudio();
    if (!ctx || (bus === "music" && !musicFilter)) return;
    try {
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        // Плавно изменить высоту тона и громкость, чтобы звук появлялся и затихал без резкого щелчка.
        osc.frequency.setValueAtTime(freqStart, now);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
        }
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + (bus === "music" ? Math.min(0.035, duration * 0.2) : 0.006));
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(g);
        g.connect(bus === "music" ? musicFilter : audioOutput(soundCategory));
        osc.start(now);
        osc.stop(now + duration + 0.04);
        osc.onended = () => {
            osc.disconnect();
            g.disconnect();
        };
    } catch {}
}

// Проиграть короткий шум (например, помехи или часть звука шага).
function playNoiseBurst(duration, freq, vol, bus = "sfx") {
    const ctx = ensureAudio();
    if (!ctx || (bus === "music" && !musicFilter)) return;
    try {
        const sr = ctx.sampleRate;
        const len = Math.max(64, Math.floor(sr * duration));
        const buf = ctx.createBuffer(1, len, sr);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const flt = audioCtx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.value = freq;
        flt.Q.value = 1.2;
        const g = audioCtx.createGain();
        g.gain.value = vol;
        src.connect(flt);
        flt.connect(g);
        g.connect(bus === "music" ? musicFilter : audioOutput(soundCategory));
        src.onended = () => {
            src.disconnect();
            flt.disconnect();
            g.disconnect();
        };
        src.start();
    } catch {}
}

// 02. ПЕРЕХОДЫ И ЭКРАННЫЕ ЭФФЕКТЫ
// DOM-элементы затемнения, названия локации и CRT-эффекта создаются один раз.
// pointer-events: none позволяет игроку взаимодействовать с холстом сквозь них.
function ensureOverlays() {
    try {
        if (!globalThis.document || !document.body) return;
        if (!crtEl) {
            crtEl = document.createElement("div");
            crtEl.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9990;background:repeating-linear-gradient(0deg,rgba(0,0,0,0.11) 0px,rgba(0,0,0,0.11) 1px,transparent 1px,transparent 3px),radial-gradient(circle at center,transparent 65%,rgba(2,6,14,0.42) 100%);";
            document.body.appendChild(crtEl);
        }
        if (!fadeEl) {
            fadeEl = document.createElement("div");
            fadeEl.style.cssText =
            "position:fixed;inset:0;background:#040812;opacity:0;pointer-events:none;z-index:9998;transition:opacity 0.28s ease-out;";
            document.body.appendChild(fadeEl);
        }
        if (!bannerEl) {
            bannerEl = document.createElement("div");
            bannerEl.style.cssText =
            "position:fixed;top:11%;left:50%;transform:translate(-50%,-12px);padding:12px 34px;background:rgba(6,12,24,0.88);border:2px solid #00e8ff;border-left:6px solid #ff2a5c;color:#e6fbff;font-family:Consolas,monospace;text-align:center;pointer-events:none;z-index:9999;opacity:0;transition:opacity 0.35s ease,transform 0.35s ease;box-shadow:0 0 24px rgba(0,232,255,0.28);";
            document.body.appendChild(bannerEl);
        }
    } catch {}
}

// При смене локации показать затемнение и затем убрать его, а также вывести название локации примерно на 2,1 секунды.
function triggerLocationTransition(layoutName) {
    try {
        ensureOverlays();
        if (fadeEl) {
            fadeEl.style.transition = "none";
            fadeEl.style.opacity = "0.92";
            void fadeEl.offsetWidth;
            fadeEl.style.transition = "opacity 0.32s ease-out";
            fadeEl.style.opacity = "0";
        }
        // Берём подписи из LOCATION_TITLES. Если у сцены нет подписи, табличка остаётся скрытой.
        const meta = LOCATION_TITLES[layoutName];
        if (bannerEl && meta) {
            bannerEl.innerHTML =
            `<div style="font-size:22px;font-weight:700;letter-spacing:3px;color:#00f0ff;">${meta[0] }</div>` +
            `<div style="font-size:12px;letter-spacing:2px;color:#ff6b8b;margin-top:3px;">${meta[1] }</div>`;
            bannerEl.style.opacity = "1";
            bannerEl.style.transform = "translate(-50%, 0px)";
            if (bannerTimer) clearTimeout(bannerTimer);
            bannerTimer = setTimeout(() => {
                if (bannerEl) {
                    bannerEl.style.opacity = "0";
                    bannerEl.style.transform = "translate(-50%, -10px)";
                }
            }, 2100);
        } else if (bannerEl) {
            bannerEl.style.opacity = "0";
        }
    } catch {}
}

// 03. ПОРТРЕТЫ, ПЕЧАТЬ РЕПЛИК И ЭЛЕКТРОННЫЙ ГОЛОС
// Полное признание Кросса определяется по фразе, которую выдаёт третья ветка допроса.
function isCrossConfession(text) {
    return text.includes("КРОСС: «Затмение» — проект Aegis");
}
// Номер кадра портрета зависит от имени говорящего; кадр 0 — герой/терминал.
function detectPortraitFrame(text) {
    if (!text) return 0;
    if (isCrossConfession(text)) return 6;
    if (text.includes("КРОСС:") || text.includes("КРОСС (")) return 5;
    if (text.includes("МАРК:")) return 1;
    if (text.includes("ВИКТОР:")) return 2;
    if (text.includes("ЛЕО:")) return 3;
    if (text.includes("РЭЙ:")) return 4;
    return 0; // СЛЕД-7, терминал, улики и «Эхо»
}

// Короткие электронные голоса. Громкость настроена с учётом разной высоты
// тона; для низких голосов добавляется тихая верхняя гармоника, чтобы их
// было слышно на фоне дождя и музыки. Все сигналы идут на штатный канал SFX.
// Каждый сигнал — одиночный звук печати, не запись настоящей речи.
function playVoiceBlip(text) {
    const jitter = 0.94 + Math.random() * 0.12;
    const voice = text.trim();
    if (/^(МАРК:|Напарник Марк$)/i.test(voice)) {
        playTone(235 * jitter, 210, 0.048, "triangle", 0.080);
        playTone(470 * jitter, 420, 0.032, "sine", 0.025);
    } else if (voice === "Курьер Кай") {
        playTone(345 * jitter, 315, 0.036, "triangle", 0.04);
    } else if (voice === "Голос с крыши" || voice === "Неизвестный голос") {
        playTone(155 * jitter, 130, 0.044, "sawtooth", 0.036);
    } else if (/^СЛЕД-7(?::|$)/i.test(voice)) {
        playTone(395 * jitter, 415, 0.033, "square", 0.044);
    } else if (isCrossConfession(voice)) {
        playTone(410 * jitter, 340, 0.04, "sawtooth", 0.058);
    } else if (/^КРОСС(?::| \(|$)/i.test(voice)) {
        playTone(320 * jitter, 275, 0.038, "sawtooth", 0.056);
    } else if (/^ВИКТОР:/i.test(voice)) {
        playTone(180 * jitter, 162, 0.049, "triangle", 0.088);
        playTone(540 * jitter, 486, 0.034, "sine", 0.033);
    } else if (/^ЛЕО:/i.test(voice)) {
        playTone(278 * jitter, 255, 0.045, "triangle", 0.074);
        playTone(556 * jitter, 510, 0.03, "sine", 0.020);
    } else if (/^РЭЙ:/i.test(voice)) {
        playTone(335 * jitter, 360, 0.041, "sine", 0.064);
    } else if (/^СИСТЕМА(?::|$)/i.test(voice)) {
        playTone(610 * jitter, 490, 0.04, "triangle", 0.066);
    } else if (voice.startsWith("[ПРОШЛОЕ") || voice.startsWith("СБОЙ")) {
        playTone(520 * jitter, 410, 0.032, "sawtooth", 0.046);
    } else if (voice.startsWith("★ НОВЫЙ ВЫВОД")) {
        playTone(470 * jitter, 510, 0.03, "sine", 0.050);
    } else {
        // Заголовки и повествование, в том числе в концовках: нейтральная печать.
        // Упоминание имени героя внутри фразы не превращает её в его реплику.
        playTone(445 * jitter, 420, 0.034, "triangle", 0.058);
    }
}

// Выбираем голос по фактической строке. Если цитата не закрылась на
// предыдущей строке (Виктор, Лео, Рэй), продолжаем тем же голосом.
// Пустая строка либо закрытая цитата отделяет реплику от повествования.
function printedLineVoice(full, idx) {
    const start = full.lastIndexOf("\n", idx) + 1;
    const end = full.indexOf("\n", start);
    const line = full.slice(start, end < 0 ? undefined : end);
    const speaker = /^(МАРК|СЛЕД-7|КРОСС|ВИКТОР|ЛЕО|РЭЙ|СИСТЕМА):/;
    if (speaker.test(line)) return line;
    // Всё сообщение о перегреве принадлежит системе, включая пояснение.
    if (full.startsWith("СИСТЕМА: ПЕРЕГРЕВ СКАНЕРА")) return "СИСТЕМА:";
    let pos = start;
    while (pos > 0) {
        const previousEnd = pos - 1;
        const previousStart = full.lastIndexOf("\n", previousEnd - 1) + 1;
        const previous = full.slice(previousStart, previousEnd);
        if (!previous.trim()) break;
        if (speaker.test(previous)) {
            const spoken = full.slice(previousStart, start);
            const opened = (spoken.match(/«/g) || []).length;
            const closed = (spoken.match(/»/g) || []).length;
            if (opened > closed) return previous;
            break;
        }
        pos = previousStart;
    }
    return line;
}

// Печатная машинка показывает реплику, заданную интерфейсом расследования или листом событий.
function updateTypewriter(tw, inst, isVisible, dt) {
    if (!inst) return;
    // Если окно скрыто, забыть старую реплику, чтобы следующая печаталась с начала.
    if (!isVisible) {
        tw.active = false;
        tw.full = "";
        tw.shown = "";
        tw.pos = 0;
        return;
    }
    const cur = inst.text || "";
    // Если текст поменялся извне, сохранить его целиком и начать вывод с первых двух символов.
    if (cur !== tw.shown && cur !== tw.full) {
        tw.full = cur;
        tw.pos = Math.min(2, cur.length);
        tw.shown = cur.slice(0, tw.pos);
        tw.active = cur.length > tw.pos;
        tw.voiceTimer = 0;
        inst.text = tw.shown;
        return;
    }
    // При активной печати показывать новые символы примерно со скоростью 82 символа в секунду и добавлять звуковые сигналы.
    if (tw.active) {
        const speed = 82;
        tw.pos = Math.min(tw.full.length, tw.pos + speed * dt);
        const idx = Math.floor(tw.pos);
        const nextShown = tw.full.slice(0, idx);
        // Считаем реальное время между сигналами, даже если на быстром
        // мониторе за этот кадр не успел напечататься новый символ.
        tw.voiceTimer += dt;
        if (nextShown !== tw.shown) {
            tw.shown = nextShown;
            inst.text = nextShown;
            const ch = tw.full[idx - 1] || "";
            if (tw.voiceTimer >= 0.055 && ch.trim() !== "") {
                tw.voiceTimer = 0;
                // Тон выбирается по текущей строке, а не по всей странице.
                // Повествование и заголовки не пропускаются даже в финалах.
                playVoiceBlip(printedLineVoice(tw.full, idx - 1));
            }
        }
        // Когда показана вся строка, завершить анимацию.
        if (idx >= tw.full.length) {
            tw.active = false;
            tw.shown = tw.full;
            inst.text = tw.full;
        }
    }
}

// Пропустить эффект печати: сразу показать полный текст обычного диалога и/или доски.
function skipActiveTypewriters(runtime) {
    try {
        if (twMain.active) {
            twMain.active = false;
            twMain.pos = twMain.full.length;
            twMain.shown = twMain.full;
            const inst = runtime.objects?.txt_Main?.getFirstInstance();
            if (inst) inst.text = twMain.full;
        }
        if (twBoard.active) {
            twBoard.active = false;
            twBoard.pos = twBoard.full.length;
            twBoard.shown = twBoard.full;
            const inst = runtime.objects?.txt_BoardStatus?.getFirstInstance();
            if (inst) inst.text = twBoard.full;
        }
    } catch {}
}

// 04. ОТКРЫТЫЕ КОНЦОВКИ
// localStorage хранит только номера ранее открытых концовок, а не текущую игру.
// Если запись отсутствует или повреждена, возвращаем пустой список.
function loadUnlockedEndings() {
    try {
        const raw = globalThis.localStorage ? localStorage.getItem(ENDING_STORAGE_KEY) : null;
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.filter((n) => [1, 2, 3, 4, 5].includes(n)) : [];
    } catch {
        return [];
    }
}

// Запомнить номер открытой концовки. Set не позволяет записать одну и ту же концовку дважды.
function recordEnding(id) {
    if (![1, 2, 3, 4, 5].includes(id)) return;
    try {
        const cur = new Set(loadUnlockedEndings());
        cur.add(id);
        if (globalThis.localStorage) {
            localStorage.setItem(ENDING_STORAGE_KEY, JSON.stringify([...cur].sort()));
        }
    } catch {}
}

// Обновить счётчик в главном меню: показать число открытых концовок и отметки рядом с названиями.
function refreshIntroEndingsBadge(runtime) {
    try {
        const inst = runtime.objects?.txt_Endings?.getFirstInstance();
        if (!inst) return;
        const unlocked = new Set(loadUnlockedEndings());
        const labels = [
            [1, "Оправдание"],
            [2, "Добровольная деактивация"],
            [3, "Спящий агент"],
            [4, "Крах Aegis"],
            [5, "Последний переход"]
        ];
        const parts = labels.map(([id, name]) => `${unlocked.has(id) ? "★" : "○" } ${id }. ${name }`);
        inst.text = `ОТКРЫТО КОНЦОВОК: ${unlocked.size } / ${labels.length }\n${parts.slice(0, 2).join("   ") }\n${parts.slice(2).join("   ") }`;
    } catch {}
}

// 05. ЗВУКОВЫЕ СИГНАЛЫ И ПОМЕХИ
// Шаги на крыше и во дворе звучат иначе, чем шаги внутри помещений.
function sfxFootstep(layoutName) {
    const wet = layoutName === "CrimeScene" || layoutName === "RoofAccess";
    const jitter = 0.9 + Math.random() * 0.2;
    if (wet) {
        playTone(115 * jitter, 58, 0.055, "sine", 0.07);
        playNoiseBurst(0.045, 1900 * jitter, 0.055);
    } else {
        playTone(155 * jitter, 72, 0.045, "triangle", 0.065);
        playNoiseBurst(0.025, 950 * jitter, 0.03);
    }
}

// Короткий сигнал нажатия мыши.
function sfxClick() {
    playTone(720, 1080, 0.055, "square", 0.065);
}
// Сигнал взаимодействия с объектом или персонажем.
function sfxInteract() {
    playTone(520, 780, 0.065, "triangle", 0.1);
    playTone(780, 1040, 0.06, "sine", 0.07, 0.04);
}
// Звук закрытия окна.
function sfxDismiss() {
    playTone(420, 210, 0.07, "triangle", 0.08);
}
// Звук открытия/переключения журнала.
function sfxJournal() {
    playTone(460, 620, 0.05, "sine", 0.08);
    playTone(620, 880, 0.07, "sine", 0.07, 0.045);
}
// Разные звуковые сигналы входа в режим воспоминаний и выхода из него.
function sfxMemoryGlitch(entering) {
    if (entering) {
        playTone(220, 880, 0.22, "sawtooth", 0.09);
        playTone(660, 140, 0.28, "triangle", 0.08, 0.04);
        playNoiseBurst(0.14, 1400, 0.06);
    } else {
        playTone(720, 240, 0.18, "sawtooth", 0.07);
    }
}
// Сигнал перегрузки памяти: нисходящие тоны и шум.
function sfxOverload() {
    playTone(980, 95, 0.36, "sawtooth", 0.14);
    playTone(460, 60, 0.42, "square", 0.11, 0.05);
    playNoiseBurst(0.32, 2200, 0.12);
}
// Звуковое подтверждение найденной улики.
function sfxClueFound() {
    playTone(523.25, 523.25, 0.12, "triangle", 0.12, 0.0);
    playTone(659.25, 659.25, 0.12, "triangle", 0.12, 0.09);
    playTone(987.77, 1046.5, 0.24, "sine", 0.13, 0.18);
}
// Звуковое подтверждение нового вывода на доске.
function sfxThoughtForged() {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => playTone(n, n * 1.01, 0.26, "sine", 0.11, idx * 0.075));
}
// У пяти концовок есть отдельные звуковые мотивы.
// Номер задаётся dossierDecision / finishDecision или tickStreet; здесь только звук.
function sfxEnding(endingId) {
    if (endingId === 1) {
        [261.63, 329.63, 392.0, 493.88, 523.25].forEach((n, idx) => playTone(n, n, 0.42, "triangle", 0.1, idx * 0.09));
    } else if (endingId === 2) {
        [329.63, 293.66, 261.63, 220.0, 164.81].forEach((n, idx) => playTone(n, n * 0.96, 0.5, "sine", 0.11, idx * 0.16));
        playTone(180, 48, 0.8, "sawtooth", 0.08, 0.75);
    } else if (endingId === 3) {
        [220.0, 233.08, 329.63, 311.13, 146.83].forEach((n, idx) => playTone(n, n, 0.42, "sawtooth", 0.08, idx * 0.12));
        playNoiseBurst(0.25, 1600, 0.08);
    } else if (endingId === 4) {
        [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => playTone(n, n, 0.55, "triangle", 0.11, idx * 0.08));
    } else if (endingId === 5) {
        playNoiseBurst(0.18, 320, 0.12);
        [146.83, 123.47, 98.0].forEach((note, index) => playTone(note, note * .94, 0.65, "sine", 0.12, index * 0.2));
    }
}

// Подсчитать сформированные выводы по трём идентификаторам thought_* в FoundIDs.
function countThoughts(foundStr) {
    if (typeof foundStr !== "string") return 0;
    let c = 0;
    if (foundStr.includes("|thought_trap|")) c++;
    if (foundStr.includes("|thought_aegis|")) c++;
    if (foundStr.includes("|thought_emp|")) c++;
    return c;
}

// Визуальное искажение всего игрового изображения при перегреве памяти: дрожание, изменение цвета и контраста. Начинается после 35 единиц перегрева.
function updateGlitchVisuals(mode, heat) {
    try {
        const canvas = globalThis.document ? document.querySelector("canvas") : null;
        if (!canvas) return;
        if (mode === "Memory" && heat > 35) {
            const intensity = Math.min(1, (heat - 35) / 65);
            const jitterX = (Math.random() - 0.5) * 10 * intensity;
            const jitterY = (Math.random() - 0.5) * 6 * intensity;
            const hue = Math.round(intensity * 28);
            const sat = (1 + intensity * 0.7).toFixed(2);
            canvas.style.transform = Math.random() < 0.35 + intensity * 0.4 ? `translate(${jitterX.toFixed(1) }px, ${jitterY.toFixed(1) }px)` : "";
            canvas.style.filter = `hue-rotate(${hue }deg) saturate(${sat }) contrast(${(1 + intensity * 0.22).toFixed(2) })`;
            // В обычном режиме вернуть изображение без искажений.
        } else {
            if (canvas.style.transform) canvas.style.transform = "";
            if (canvas.style.filter) canvas.style.filter = "";
        }
    } catch {}
}

// 06. АДАПТИВНАЯ МУЗЫКА
// Три композиции генерируются существующим синтезатором из частот нот.
// Вся музыка подключена к каналу настроек «Музыка».
// Сыграть несколько длинных нот одновременно: это создаёт мягкий фоновый аккорд.
function playPadChord(freqs, duration, vol = 0.035) {
    const ctx = ensureAudio();
    if (!ctx || !musicFilter) return;
    try {
        const now = ctx.currentTime;
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(620, now);
        flt.frequency.linearRampToValueAtTime(1050, now + duration * 0.45);
        flt.frequency.linearRampToValueAtTime(480, now + duration);
        flt.connect(musicFilter);

        let remaining = freqs.length;
        for (const f of freqs) {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(f, now);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(vol, now + 0.35);
            g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(g);
            g.connect(flt);
            osc.start(now);
            osc.stop(now + duration + 0.05);
            osc.onended = () => {
                osc.disconnect();
                g.disconnect();
                if (--remaining === 0) flt.disconnect();
            };
        }
    } catch {}
}

// Композиция 1: детективный нуар (78 ударов в минуту). Числа в списках — частоты нот.
const NOIR_CHORDS = [
    [146.83, 220.0, 261.63, 329.63], // Dm9
    [116.54, 174.61, 220.0, 293.66], // Bbmaj7
    [196.0, 233.08, 293.66, 349.23], // Gm7
    [110.0, 164.81, 220.0, 277.18] // A7 / A
];
const NOIR_BASS = [73.42, 58.27, 98.0, 55.0]; // D2, Bb1, G2, A1
const NOIR_ARP = [
    293.66,
    349.23,
    440.0,
    523.25,
    440.0,
    349.23,
    329.63,
    293.66,
    233.08,
    293.66,
    349.23,
    440.0,
    349.23,
    293.66,
    261.63,
    233.08,
    196.0,
    233.08,
    293.66,
    349.23,
    293.66,
    233.08,
    220.0,
    196.0,
    220.0,
    277.18,
    329.63,
    440.0,
    329.63,
    277.18,
    220.0,
    164.81
];
const NOIR_MELODY = {
    0: 587.33,
    4: 523.25,
    6: 440.0,
    10: 349.23,
    16: 523.25,
    20: 440.0,
    22: 392.0,
    26: 329.63,
    32: 587.33,
    36: 659.25,
    40: 523.25,
    44: 440.0,
    48: 440.0,
    52: 392.0,
    56: 329.63,
    60: 293.66
};

// Один шаг детективной композиции. 64 шага повторяются по кругу; числа — частоты нот в герцах.
function stepNoirMusic() {
    if (!audioCtx || audioCtx.state !== "running" || settings.volumes[0] <= 0) return;
    const s = musicStep % 64;
    const bar = Math.floor(s / 16);
    const beat = s % 16;
    musicStep++;

    // Длинный фоновый аккорд каждые 16 шагов (примерно 3 секунды).
    if (beat === 0) {
        playPadChord(NOIR_CHORDS[bar], 3.15, 0.024);
    }
    // Низкие ноты задают ритм и бас.
    const bassFreq = NOIR_BASS[bar];
    if (beat % 4 === 0) {
        playTone(bassFreq, bassFreq * 0.99, 0.42, "triangle", 0.11, 0, "music");
    } else if (beat % 4 === 2) {
        playTone(bassFreq * 2, bassFreq * 2, 0.18, "sine", 0.045, 0, "music");
    }
    // Приглушённые ударные звучат в игровых локациях, но не в меню и вступлении.
    if (GAME_LAYOUTS.has(currentLayout)) {
        if (beat === 0 || beat === 10) playTone(92, 36, 0.14, "sine", 0.11, 0, "music");
        if (beat === 8) playNoiseBurst(0.08, 720, 0.028, "music");
    }
    // Арпеджио: ноты аккорда звучат по очереди.
    if (s % 2 === 0) {
        const aNote = NOIR_ARP[(s / 2) % NOIR_ARP.length];
        playTone(aNote, aNote, 0.34, "sine", 0.036, 0, "music");
    }
    // Основная мелодия из редких протяжных нот.
    const mNote = NOIR_MELODY[s];
    if (mNote) {
        playTone(mNote, mNote * 1.003, 0.95, "triangle", 0.048, 0, "music");
        playTone(mNote * 0.5, mNote * 0.5, 0.85, "sine", 0.025, 0.02, "music");
    }
}

// Композиция 2: напряжённая музыка допросной (84 удара в минуту).
function stepInterrogationMusic() {
    if (!audioCtx || audioCtx.state !== "running" || settings.volumes[0] <= 0) return;
    const s = musicStep % 32;
    musicStep++;
    if (s % 16 === 0) playPadChord([73.42, 110.0, 155.56], 2.9, 0.024); // напряжённый аккорд
    if (s % 4 === 0) playTone(68, 34, 0.16, "sine", 0.13, 0, "music"); // звук, напоминающий сердцебиение
    if (s % 4 === 1) playTone(62, 32, 0.12, "sine", 0.07, 0, "music");
    if (s % 2 === 0) playNoiseBurst(0.02, 4200, 0.014, "music"); // звук тикающих часов
    const chimes = { 0: 293.66, 6: 311.13, 14: 220.0, 20: 277.18, 28: 293.66 };
    if (chimes[s]) playTone(chimes[s], chimes[s], 0.65, "triangle", 0.038, 0, "music");
}

// Композиция 3: электронный ритм клуба «Неон-9» (120 ударов в минуту).
function stepClubMusic() {
    if (!audioCtx || audioCtx.state !== "running" || settings.volumes[0] <= 0) return;
    const s = musicStep % 16;
    musicStep++;
    if (s % 4 === 0) playTone(135, 38, 0.16, "sine", 0.22, 0, "music");
    if (s % 4 === 2) playTone(3200, 1800, 0.035, "square", 0.025, 0, "music");
    const bassNotes = [55, 55, 110, 55, 55, 55, 98, 55, 43.65, 43.65, 87.31, 43.65, 49, 49, 98, 65.41];
    const b = bassNotes[s];
    playTone(b, b * 0.98, 0.11, "sawtooth", 0.07, 0, "music");
    const arp = { 0: 440, 3: 523.25, 6: 659.25, 8: 349.23, 11: 440, 14: 587.33 };
    if (arp[s]) playTone(arp[s], arp[s], 0.11, "triangle", 0.045, 0, "music");
}

// Выбрать музыку по имени композиции. При смене сцены прежний таймер останавливается,
// а старые ноты плавно затихают. Один таймер на всю игру предотвращает наложение треков.
function setMusicTrack(track) {
    if (!audioCtx) return;
    if (track === activeMusicTrack && (musicInterval !== null || !track)) return;
    if (musicInterval !== null) {
        clearInterval(musicInterval);
        musicInterval = null;
    }
    if (musicTrackGain) {
        const oldGain = musicTrackGain, oldFilter = musicFilter;
        oldGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
        setTimeout(() => {
            oldFilter.disconnect();
            oldGain.disconnect();
        }, 450);
    }
    activeMusicTrack = track;
    musicStep = 0;
    musicFilter = null;
    musicTrackGain = null;
    if (!track) return;
    musicFilter = audioCtx.createBiquadFilter();
    musicFilter.type = "lowpass";
    musicFilter.Q.value = 0.7;
    musicFilter.frequency.value = musicCutoff;
    musicTrackGain = audioCtx.createGain();
    musicTrackGain.gain.value = 1;
    musicFilter.connect(musicTrackGain);
    // Направляем музыкальный сигнал через общий регулятор громкости музыки.
    musicTrackGain.connect(audioOutput(0));
    const [step, interval] = track === "club" ? [stepClubMusic, 125] : track === "interrogation" ? [stepInterrogationMusic, 178] : [stepNoirMusic, 192];
    step();
    musicInterval = setInterval(step, interval);
}

// Выбрать композицию для текущего экрана. На системной загрузке оставляем только её штатные сигналы.
function musicForLayout(lay) {
    if (lay === "CyberBar") return "club";
    if (lay === "Interrogation") return "interrogation";
    if (!lay || lay === "Layout_Boot" || lay === "Layout_SystemBoot") return "";
    return "noir";
}

// На паузе и в режиме воспоминания музыка становится глуше, но её громкость остаётся управляемой.
// Фильтр меняется лишь при изменении состояния, чтобы не перезапускать плавный переход каждый кадр.
function updateMusicMood(rt) {
    const gv = rt.globalVars;
    const cutoff = gv?.PauseState ? 420 : gv?.GameMode === "Memory" ? 650 : 18000;
    if (cutoff === musicCutoff) return;
    musicCutoff = cutoff;
    if (musicFilter && audioCtx) musicFilter.frequency.setTargetAtTime(cutoff, audioCtx.currentTime, 0.18);
}

// При смене локации обновить фоновые звуки, показать переход и очистить состояние печати диалогов.
function updateSceneAmbience(layoutName, runtime) {
    if (layoutName === currentLayout) return;
    const wasFirst = currentLayout === "";
    currentLayout = layoutName;
    if (!wasFirst) triggerLocationTransition(layoutName);
    if (layoutName === "Layout_MainMenu" && runtime) refreshIntroEndingsBadge(runtime);

    // Не переносить состояние печати текста из старой локации в новую.
    twMain.active = false;
    twMain.full = "";
    twMain.shown = "";
    twBoard.active = false;
    twBoard.full = "";
    twBoard.shown = "";

    // Настроить громкость и характер дождя в зависимости от сцены; в остальных помещениях дождь затихает.
    if (rainGain && audioCtx) {
        const now = audioCtx.currentTime;
        if (layoutName === "Layout_Intro" || layoutName === "Layout_CrimeScene") {
            rainFilter.frequency.setTargetAtTime(1050, now, 0.2);
            rainGain.gain.setTargetAtTime(0.12, now, 0.25);
        } else if (layoutName === "RoofAccess") {
            rainFilter.frequency.setTargetAtTime(1450, now, 0.2);
            rainGain.gain.setTargetAtTime(0.16, now, 0.25);
        } else if (layoutName === "CrimeScene" || layoutName === "Street") {
            rainFilter.frequency.setTargetAtTime(1000, now, 0.2);
            rainGain.gain.setTargetAtTime(0.10, now, 0.25);
        } else {
            rainGain.gain.setTargetAtTime(0.0, now, 0.25);
        }
    }
    // Музыка автоматически меняется при переходе в другую локацию.
    setMusicTrack(musicForLayout(layoutName));
}

// Обновить портреты обычного диалога и Кросса; различаем их по UID и состоянию окон.
function updatePortraitSprites(runtime, lay, gv) {
    try {
        const pType = runtime.objects?.ui_Portrait;
        if (!pType) return;
        const portraits = pType.getAllInstances();
        if (!portraits.length) return;
        const mainSource = twMain.full || (runtime.objects?.txt_Main?.getFirstInstance()?.text || "");
        const boardSource = twBoard.full || (runtime.objects?.txt_BoardStatus?.getFirstInstance()?.text || "");
        for (const p of portraits) {
            // У портрета допроса собственный UID: оба окна теперь находятся внизу экрана.
            if (!(lay === "Interrogation" && p.uid === 91)) {
                p.opacity = gv.DialogOpen === 1 ? 1 : 0;
                if (gv.DialogOpen === 1) {
                    p.animationFrame = detectPortraitFrame(mainSource);
                }
            } else {
                const showInterrog = lay === "Interrogation" && gv.BoardOpen === 1;
                p.opacity = showInterrog ? 1 : 0;
                if (showInterrog) {
                    p.animationFrame = isCrossConfession(boardSource) ? 6 : 5;
                }
            }
        }
    } catch {}
}

// 07. ОБНОВЛЕНИЕ ЗВУКА И ВИЗУАЛЬНЫХ ЭФФЕКТОВ
// Первый runOnStartup подписывает обработчики эффектов; основная логика — в конце файла.
runOnStartup(async(runtime) => {
    ensureOverlays();

    // Первое нажатие разрешает звук в браузере; при обычной игре клик также завершает печать текущего текста.
    globalThis.addEventListener("pointerdown", () => {
        ensureAudio();
        if (runtime.globalVars?.PauseState) {
            sfxClick();
            return;
        }
        sfxClick();
        skipActiveTypewriters(runtime);
        updateSceneAmbience(runtime.layout ? runtime.layout.name : "", runtime);
    });

    // Звуковые реакции на клавиши E, J, Esc.
    globalThis.addEventListener("keydown", (e) => {
        if (e.repeat || runtime.globalVars?.PauseState) return;
        ensureAudio();
        updateSceneAmbience(runtime.layout ? runtime.layout.name : "", runtime);
        if (e.code === "KeyE") {
            sfxInteract();
        } else if (e.code === "KeyJ") {
            sfxJournal();
        } else if (e.code === "Escape") {
            sfxDismiss();
        }
    });

    // Каждый кадр обновлять эффекты основной игры. При паузе этот обработчик ничего не делает.
    runtime.addEventListener("tick", () => {
        if (runtime.globalVars?.PauseState) return;
        try {
            const dt = runtime.dt || 0.016;
            const lay = runtime.layout ? runtime.layout.name : "";
            if (lay !== currentLayout) updateSceneAmbience(lay, runtime);
            if (lay === "Layout_MainMenu") refreshIntroEndingsBadge(runtime);

            // Когда скорость игрока выше 30, проигрывать шаг примерно раз в 0,23 секунды.
            const player = runtime.objects?.spr_Player?.getFirstInstance();
            if (player && player.behaviors && player.behaviors.EightDir) {
                const spd = player.behaviors.EightDir.speed;
                if (spd > 30) {
                    stepTimer += dt;
                    if (stepTimer >= 0.23) {
                        stepTimer = 0;
                        sfxFootstep(lay);
                    }
                } else {
                    stepTimer = 0.16;
                }
            }

            // Глобальные переменные Construct сообщают, открыт ли диалог, сколько улик собрано и каков режим памяти.
            const gv = runtime.globalVars;
            if (!gv) return;

            // Печатная машинка для диалогов, доски дела и допроса.
            const txtMainInst = runtime.objects?.txt_Main?.getFirstInstance();
            updateTypewriter(twMain, txtMainInst, gv.DialogOpen === 1, dt);

            const txtBoardInst = runtime.objects?.txt_BoardStatus?.getFirstInstance();
            updateTypewriter(twBoard, txtBoardInst, gv.BoardOpen === 1, dt);
            if (lay === 'Police' && gv.CaseSolved > 0 && gv.BoardOpen) renderEndingBody(runtime);

            // Обновить портрет говорящего в активном окне.
            updatePortraitSprites(runtime, lay, gv);

            // Обновить визуальные помехи и предупреждающий сигнал при высоком перегреве памяти.
            const heat = Number(gv.MemoryHeat || 0);
            updateGlitchVisuals(gv.GameMode, heat);

            if (gv.GameMode === "Memory" && heat > 55) {
                warnTimer += dt;
                const period = heat > 80 ? 0.24 : 0.45;
                if (warnTimer >= period) {
                    warnTimer = 0;
                    playTone(heat > 80 ? 880 : 620, 440, 0.06, "sawtooth", 0.06);
                }
            } else {
                warnTimer = 0;
            }

            // Заметить смену режима и отличить обычный выход из памяти от перегрузки.
            if (gv.GameMode !== lastMode) {
                if (lastMode === "Memory" && lastHeat >= 95) {
                    sfxOverload();
                } else {
                    sfxMemoryGlitch(gv.GameMode === "Memory");
                }
                lastMode = gv.GameMode;
            }
            lastHeat = heat;

            // Сравнить количество улик с предыдущим кадром. Если число выросло, проиграть сигнал один раз.
            if (gv.CluesCount > lastClues) {
                lastClues = gv.CluesCount;
                sfxClueFound();
            } else if (gv.CluesCount < lastClues) {
                lastClues = gv.CluesCount;
            }

            // Сравнить число сформированных выводов с предыдущим кадром.
            const tCount = countThoughts(gv.FoundIDs);
            if (tCount > lastThoughts) {
                lastThoughts = tCount;
                sfxThoughtForged();
            } else if (tCount < lastThoughts) {
                lastThoughts = tCount;
            }

            // При первом обнаружении результата расследования записать концовку и проиграть её мелодию.
            if (gv.CaseSolved > 0 && lastSolved === 0) {
                lastSolved = gv.CaseSolved;
                recordEnding(gv.CaseSolved);
                sfxEnding(gv.CaseSolved);
            } else if (gv.CaseSolved === 0) {
                lastSolved = 0;
            }
        } catch {}
    });
});

// 08. ВСТУПЛЕНИЕ — РЕЗЕРВНЫЕ ДИАЛОГИ
// Основной список загружается из files/Intro_dialogues.json при запуске игры (см. конец файла).
// Этот массив используется, если файл не удалось загрузить.
// Каждая запись: id — уникальное имя реплики; stage — этап; type — вид сообщения;
// character — говорящий; text — текст; next_id — имя следующей записи (END — конец).
// Если нужно менять сюжет, редактируйте основной JSON и поддерживайте резервный список в соответствии с ним.
// Не меняйте id/next_id без проверки связей; некоторые id также используются для специальных эффектов и переходов.
const INTRO_FALLBACK = [
    {
        "id": "MEM_001",
        "stage": 1,
        "type": "dialogue",
        "character": "Курьер Кай",
        "text": "СЛЕД-7? Хорошо, что ты пришёл. У меня есть кое-что, что ты должен увидеть.",
        "next_id": "MEM_002"
    },
    {
        "id": "MEM_002",
        "stage": 1,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Ты говорил, что это срочно. Что случилось?",
        "next_id": "MEM_003A"
    },
    {
        "id": "MEM_003A",
        "stage": 1,
        "type": "dialogue",
        "character": "Курьер Кай",
        "text": "Я скопировал их данные, но они уже знают об этом.",
        "next_id": "MEM_004A"
    },
    {
        "id": "MEM_004A",
        "stage": 1,
        "type": "dialogue",
        "character": "Неизвестный голос",
        "text": "Цель подтверждена. Начинайте.",
        "next_id": "MEM_005A"
    },
    {
        "id": "MEM_005A",
        "stage": 1,
        "type": "dialogue",
        "character": "Курьер Кай",
        "text": "Сзади!",
        "next_id": "MEM_003"
    },
    {
        "id": "MEM_003",
        "stage": 1,
        "type": "system_error",
        "character": "Система",
        "text": "КРИТИЧЕСКАЯ ОШИБКА. ПОТЕРЯ СИГНАЛА.\nПОВРЕЖДЕНИЕ СЕКТОРА ПАМЯТИ #04.",
        "next_id": "BOOT_001"
    },
    {
        "id": "BOOT_001",
        "stage": 2,
        "type": "loading",
        "character": "Система",
        "text": "02:42 — аварийная перезагрузка СЛЕД-7.",
        "next_id": "BOOT_002"
    },
    {
        "id": "BOOT_002",
        "stage": 2,
        "type": "loading",
        "character": "Система",
        "text": "Проверка зрения и двигательных систем…",
        "next_id": "BOOT_003"
    },
    {
        "id": "BOOT_003",
        "stage": 2,
        "type": "loading",
        "character": "Система",
        "text": "Восстановление памяти…",
        "next_id": "BOOT_004"
    },
    {
        "id": "BOOT_004",
        "stage": 2,
        "type": "loading_warning",
        "character": "Система",
        "text": "Сектор памяти #04 повреждён.",
        "next_id": "BOOT_005"
    },
    {
        "id": "BOOT_005",
        "stage": 2,
        "type": "loading",
        "character": "Система",
        "text": "Модуль эхо-памяти готов к работе [Q].",
        "next_id": "POL_001"
    },
    {
        "id": "POL_001",
        "stage": 2,
        "type": "dialogue",
        "character": "Система",
        "text": "02:43. Полицейский отдел Ново-Китежа.",
        "next_id": "POL_002"
    },
    {
        "id": "POL_002",
        "stage": 2,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Как я здесь оказался? Почему ничего не помню?",
        "next_id": "POL_003"
    },
    {
        "id": "POL_003",
        "stage": 2,
        "type": "dialogue",
        "character": "Система",
        "text": "Эхо-память [Q] восстанавливает события по обрывкам памяти и записям ближайших устройств. Данные могут быть неточными. При долгом сканировании возможен перегрев.",
        "next_id": "POL_004"
    },
    {
        "id": "POL_004",
        "stage": 2,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Значит, я не могу полностью доверять даже собственным воспоминаниям.",
        "next_id": "POL_005"
    },
    {
        "id": "POL_005",
        "stage": 2,
        "type": "dialogue",
        "character": "Система",
        "text": "Внутренний отдел: приказ о деактивации СЛЕД-7.",
        "next_id": "POL_006"
    },
    {
        "id": "POL_006",
        "stage": 2,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Что?.. За что?",
        "next_id": "POL_007"
    },
    {
        "id": "POL_007",
        "stage": 3,
        "type": "notification",
        "character": "Система",
        "text": "ВХОДЯЩИЙ ВЫЗОВ: НАПАРНИК МАРК",
        "next_id": "DISP_001"
    },
    {
        "id": "DISP_001",
        "stage": 3,
        "type": "dialogue",
        "character": "Напарник Марк",
        "text": "Наконец-то! Я боялся, что ты больше не очнёшься.",
        "next_id": "DISP_002"
    },
    {
        "id": "DISP_002",
        "stage": 3,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Марк, что произошло?",
        "next_id": "DISP_003"
    },
    {
        "id": "DISP_003",
        "stage": 3,
        "type": "dialogue",
        "character": "Напарник Марк",
        "text": "В 02:15 во дворе стреляли в Кая. Он жив, сейчас в больнице. За минуту до выстрела камеры отключили с помощью твоего служебного ключа.",
        "next_id": "DISP_004"
    },
    {
        "id": "DISP_004",
        "stage": 3,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Я почти ничего не помню. Кто меня сюда доставил?",
        "next_id": "DISP_005"
    },
    {
        "id": "DISP_005",
        "stage": 3,
        "type": "dialogue",
        "character": "Напарник Марк",
        "text": "Патруль. Тебя нашли без сознания во дворе и доставили сюда на диагностику.",
        "next_id": "DISP_006"
    },
    {
        "id": "DISP_006",
        "stage": 3,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Меня обвиняют в покушении?",
        "next_id": "DISP_007"
    },
    {
        "id": "DISP_007",
        "stage": 3,
        "type": "dialogue",
        "character": "Напарник Марк",
        "text": "Да. Я задержал исполнение приказа, пока идёт диагностика. Проверь, что случилось. Найдём доказательства — я помогу.",
        "next_id": "DISP_008"
    },
    {
        "id": "DISP_008",
        "stage": 3,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Понял. Мне нужно восстановить события той ночи.",
        "next_id": "DISP_009"
    },
    {
        "id": "DISP_009",
        "stage": 3,
        "type": "notification",
        "character": "Система",
        "text": "ДЕЛО №04 // ПОКУШЕНИЕ НА КУРЬЕРА КАЯ",
        "next_id": "CRIME_001"
    },
    {
        "id": "CRIME_001",
        "stage": 4,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Двор Сектора 4… Здесь всё началось.",
        "next_id": "CRIME_002"
    },
    {
        "id": "CRIME_002",
        "stage": 4,
        "type": "dialogue",
        "character": "Напарник Марк",
        "text": "Журнал доступа ещё на сервере. И в допросной ждёт Кросс — его задержали возле «Неона».",
        "next_id": "CRIME_003"
    },
    {
        "id": "CRIME_003",
        "stage": 4,
        "type": "dialogue",
        "character": "СЛЕД-7",
        "text": "Начну с участка. А потом вернусь во двор.",
        "next_id": "END"
    }
];

// 09. НАСТРОЙКИ И ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// Отдельный ключ localStorage; настройки не зависят от журнала и счётчика концовок.
const SLED_SETTINGS_KEY = 'sled7_settings_v4_release_348eec7633ca';
// Списки внутренних имён сцен: игровые локации, вступление и все сцены, где разрешена пауза.
const GAME_LAYOUTS = new Set(['Police', 'Interrogation', 'CrimeScene', 'RoofAccess', 'CyberBar']);
const CUT_LAYOUTS = new Set(['Layout_Intro', 'Layout_SystemBoot', 'Layout_Police', 'Layout_CrimeScene']);
const PAUSABLE_LAYOUTS = new Set([...GAME_LAYOUTS, ...CUT_LAYOUTS, 'Layout_Boot', 'Street']);
// Ограничить число диапазоном от 0 до 1 (например, громкость не может быть ниже 0% или выше 100%).
const clamp01 = n => Math.max(0, Math.min(1, n));
// Прочитать данные из памяти браузера; если их нет или они не читаются, вернуть значение по умолчанию.
function readStored(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}
// Записать данные в память браузера в текстовом формате JSON.
function writeStored(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {}
}
// Настройки по умолчанию: музыка 50%, звуки 50%, окружение 50%, оконный режим, автодиалоги выключены.
const savedSettings = readStored(SLED_SETTINGS_KEY, {});
const settings = { volumes: [0.5, 0.5, 0.5], mode: 0, auto: false };
// Восстановить допустимые значения громкости и автодиалога.
// Реальный режим экрана определяется по fullscreenElement, а не по старой записи.
if (Array.isArray(savedSettings.volumes) && savedSettings.volumes.length === 3) settings.volumes = savedSettings.volumes.map((n, i) => Number.isFinite(n) ? clamp01(n) : settings.volumes[i]);
settings.mode = globalThis.document?.fullscreenElement ? 1 : 0;
settings.auto = savedSettings.auto === true;
// Звуковые каналы и вспомогательные переменные. Номер канала: 0 — музыка, 1 — эффекты, 2 — окружение.
let audioBuses = null, soundCategory = 1, introHum = null, introHumGain = null, bootLineCount = 0;
// Подготовить три независимых регулятора громкости Web Audio; создать их только один раз.
function getAudioBuses() {
    if (!audioCtx) return null;
    if (!audioBuses) {
        audioBuses = [0, 1, 2].map(i => {
            const g = audioCtx.createGain();
            g.gain.value = settings.volumes[i];
            g.connect(audioCtx.destination);
            return g;
        });
    }
    return audioBuses;
}
// Получить нужный звуковой канал для подключения очередного звука.
function audioOutput(category) {
    return getAudioBuses()?.[category] || audioCtx.destination;
}
// Передать сохранённые значения громкости всем трём каналам с коротким плавным изменением.
function syncAudioSettings() {
    const bs = getAudioBuses();
    if (bs) bs.forEach((g, i) => g.gain.setTargetAtTime(settings.volumes[i], audioCtx.currentTime, .04));
}
// Тихий гул полицейского отдела во вступлении. Громкость плавно появляется и затихает при смене сцены.
function setIntroHum(enabled) {
    if (!audioCtx) return;
    try {
        if (!introHum) {
            introHum = audioCtx.createOscillator();
            introHum.type = 'sine';
            introHum.frequency.value = 62;
            introHumGain = audioCtx.createGain();
            introHumGain.gain.value = 0;
            introHum.connect(introHumGain);
            introHumGain.connect(audioOutput(2));
            introHum.start();
        }
        introHumGain.gain.setTargetAtTime(enabled ? .018 : 0, audioCtx.currentTime, .3);
    } catch {}
}
// Сохранить настройки и сразу применить громкость.
function saveSettings() {
    writeStored(SLED_SETTINGS_KEY, settings);
    syncAudioSettings();
}
// Вспомогательные сокращения для Construct: inst — первый объект указанного типа, instances — все его экземпляры.
const inst = (rt, name) => rt.objects[name]?.getFirstInstance();
const instances = (rt, name) => rt.objects[name]?.getAllInstances() || [];
// Найти конкретный объект по тегу (метке), например ползунок музыки среди одинаковых объектов.
function tagged(rt, name, role) {
    return instances(rt, name).find(i => i.hasTag(role));
}
// Изменить текст первого объекта указанного типа, если он есть на сцене.
function setText(rt, name, text) {
    const i = inst(rt, name);
    if (i) i.text = text;
}
// Изменить прозрачность всех экземпляров указанного типа.
function setOpacity(rt, name, opacity) {
    for (const i of instances(rt, name)) i.opacity = opacity;
}
// Проверить, находится ли указатель мыши внутри видимого объекта. Координаты переводятся из браузера в координаты слоя Construct.
function pointerOver(rt, i, event) {
    if (!i || !i.isVisible || i.opacity <= 0) return false;
    let p = event ? i.layer.cssPxToLayer(event.clientX, event.clientY) : rt.objects.Mouse.getMousePosition(i.layer.name);
    return i.containsPoint(...p);
}
// Общая функция для кнопок: кадр 0 — обычная, 1 — наведение/выбор, 2 — нажатие. disabled/отключённая кнопка приглушается. Благодаря одной функции не нужны отдельные Event Sheet события для каждой кнопки.
function buttonState(rt, i, selected = false, enabled = true) {
    if (!i) return;
    const hovered = enabled && pointerOver(rt, i);
    i.opacity = enabled ? 1 : .42;
    const frame = hovered && rt.objects.Mouse.isMouseButtonDown(0) ? 2 : hovered || selected ? 1 : 0;
    if (i.animationFrame !== frame) i.animationFrame = frame;
}
// Изменить текст элемента настроек, найденного по тегу.
function tagText(rt, role, text) {
    const i = tagged(rt, 'Text_Music', role);
    if (i) i.text = text;
}
// Новое расследование очищает архив, шкафчики, улики, выводы и текущий финал.
// Открытые ранее концовки и настройки пользователя сохраняются отдельно.
function resetInvestigation(rt) {
    caseArchive.clear();
    openedClubLockers.clear();
    Object.assign(rt.globalVars, {
        GameMode: 'Normal',
        MemoryHeat: 0,
        FoundIDs: '|',
        CluesCount: 0,
        DialogOpen: 0,
        SyncDialogClose: 0,
        BoardOpen: 0,
        SelClue1: '',
        PairKey: '',
        CaseSolved: 0,
        SeatTarget: ''
    });
}

// 10. УПРАВЛЕНИЕ ВСТУПИТЕЛЬНЫМИ СЦЕНАМИ
// IntroDialogue выбирает узел по id и переходит к следующей реплике по next_id.
class IntroDialogue {
    // При создании построить быстрый поиск по id и подготовить начальное состояние диалога.
    constructor(rows) {
        this.map = new Map(rows.map(r => [r.id, { ...r }]));
        this.active = false;
        this.node = null;
        this.elapsed = 0;
    }
    // Выбрать реплику по id, сбросить её таймер и запомнить её позицию.
    start(id) {
        this.node = this.map.get(id);
        this.active = !!this.node;
        this.elapsed = 0;
        return this.node;
    }
    // Перейти к следующей реплике; если диалог неактивен, ничего не делать.
    next() {
        if (!this.active || !this.node) return null;
        return this.start(this.node.next_id);
    }
}
// До загрузки JSON используем резервные реплики.
let introRows = INTRO_FALLBACK;
let dialogue = new IntroDialogue(introRows);
// У каждой вступительной сцены есть id первой реплики. BOOT_LINES содержит только сообщения системной загрузки.
const CUT_START = {
    Layout_Intro: 'MEM_001',
    Layout_SystemBoot: 'BOOT_001',
    Layout_Police: 'POL_001',
    Layout_CrimeScene: 'CRIME_001'
};
let BOOT_LINES = introRows.filter(r => r.id.startsWith('BOOT_'));
// Рабочие переменные интерфейса: время сцены, перетаскиваемый ползунок, нажатая кнопка, выбранный экранный режим, таймеры автодиалога и затемнения.
let currentUI = '', sceneTime = 0, loadingTime = 0, drag = null, pressed = null, selectedMode = settings.mode, modeMessage = '', launchPending = false, gameAutoTime = 0, gameAutoText = '', cinematicOutro = 0;
// Показать текущую реплику или системное сообщение. Обычный диалог и уведомление используют разные элементы интерфейса.
function showCutNode(rt, node) {
    if (!node) return;
    const isMessage = node.type === 'system_error' || node.type === 'notification';
    setOpacity(rt, 'IntroPanel', isMessage ? 0 : 1);
    setOpacity(rt, 'IntroSpeaker', isMessage ? 0 : 1);
    setOpacity(rt, 'IntroText', isMessage ? 0 : 1);
    setText(rt, 'IntroSpeaker', node.character.toUpperCase());
    if (isMessage) {
        twCut.active = false;
        twCut.full = '';
        twCut.shown = '';
        setText(rt, 'IntroText', '');
    } else {
        twCut.full = node.text;
        twCut.pos = Math.min(2, node.text.length);
        twCut.shown = node.text.slice(0, twCut.pos);
        twCut.active = node.text.length > twCut.pos;
        twCut.voiceTimer = 0;
        twCut.speaker = node.character;
        setText(rt, 'IntroText', twCut.shown);
    }
    setText(rt, 'IntroNotice', isMessage ? node.text : '');
    setOpacity(rt, 'IntroNotice', isMessage ? 1 : 0);
    setText(rt, 'IntroHint', node.id === 'POL_007' ? 'ПРОБЕЛ / КЛИК — ПРИНЯТЬ ВЫЗОВ   |   TAB — ПРОПУСТИТЬ ПРОЛОГ   |   ESC — МЕНЮ' :`ПРОБЕЛ / КЛИК — ДАЛЕЕ   |   TAB — ПРОПУСТИТЬ   |   E — АВТО: ${settings.auto ? 'ВКЛ' : 'ВЫКЛ' }   |   ESC — МЕНЮ`);
    if (node.id === 'MEM_003') {
        playNoiseBurst(0.18, 850, 0.16);
        sfxOverload();
    }
    else if (node.id === 'POL_007') {
        playTone(660, 880, .16, 'sine', .09);
        playTone(880, 660, .16, 'sine', .09, .2);
    }
    else if (node.id === 'DISP_009') {
        sfxClueFound();
    }
    else {
        playVoiceBlip(node.character);
    }
}

// 11. ПАУЗА И НАСТРОЙКИ ВО ВРЕМЯ ИГРЫ
// PauseState — общий протокол ES_Main и JavaScript:
//   0 — игра; 1 — запрос открытия настроек; 2 — настройки открыты;
//   3 — запрос продолжения; 4 — переход в главное меню; 5 — открыт журнал.
// PAUSE_UI_TYPES и GAME_UI_TYPES перечисляют типы объектов двух интерфейсов.
// Настройки открываются поверх текущей сцены, без перезагрузки локации.
const PAUSE_UI_TYPES = [
    'Sprite_SettingsPanel',
    'Text_SettingsTitle',
    'Text_Music',
    'Sprite_ButtonBack',
    'Sprite_SliderTrack',
    'Sprite_SliderKnob',
    'Text_MusicValue'
];
const GAME_UI_TYPES = [
    "Bar_Fill",
    "IntroBlack",
    "IntroHint",
    "IntroNotice",
    "IntroPanel",
    "IntroProgress",
    "IntroSpeaker",
    "IntroText",
    "txt_BoardStatus",
    "txt_BoardTitle",
    "txt_Btn",
    "txt_DialogHint",
    "txt_Endings",
    "txt_Hud",
    "txt_Label",
    "txt_Main",
    "txt_Prompt",
    "ui_BoardPanel",
    "ui_Panel",
    "ui_Portrait",
    "ui_TopBar"
];
const SETTINGS_BACKGROUND = [0.01, 0.02, 0.04];
// Снимок состояния перед паузой: видимость объектов, фон слоя и скорость времени. Это не сохранение на диск.
let pauseSnapshot = null;
// Найти только те элементы настроек, которые имеют специальную метку pause-ui.
function pauseControls(rt) {
    return PAUSE_UI_TYPES.flatMap(n => instances(rt, n)).filter(i => i.hasTag('pause-ui'));
}
// Открыть настройки в той же локации, не перезагружая её. Сохранить состояние интерфейса, скрыть игровые окна и остановить игровое время.
function openGameSettings(rt) {
    if (!PAUSABLE_LAYOUTS.has(rt.layout.name) || rt.globalVars.PauseState !== 1) return;
    const controls = pauseControls(rt);
    const layer = controls[0]?.layer;
    if (!layer || !controls.length) {
        rt.globalVars.PauseState = 0;
        console.error('SLED: settings instances missing');
        return;
    }
    // Запомнить видимость каждого игрового объекта на слое настроек, а также старый фон и скорость игры.
    const gameUI = GAME_UI_TYPES.flatMap(n => instances(rt, n)).filter(i => i.layer === layer && !i.hasTag('pause-ui')).map(i => [i, i.isVisible]);
    pauseSnapshot = {
        timeScale: rt.timeScale,
        layer,
        transparent: layer.isTransparent,
        background: [...layer.backgroundColor],
        gameUI,
        controls
    };
    // Остановить время игры. Состояние 2 сообщает остальным обработчикам, что открыты настройки.
    rt.timeScale = 0;
    rt.globalVars.PauseState = 2;
    // Сделать фон непрозрачным, чтобы игровая сцена не просвечивала через меню.
    layer.backgroundColor = SETTINGS_BACKGROUND;
    layer.isTransparent = false;
    // Скрыть игровой интерфейс и показать элементы настроек; убрать временные визуальные эффекты.
    for (const [i] of gameUI) i.isVisible = false;
    for (const i of controls) i.isVisible = true;
    updateGlitchVisuals('Normal', 0);
    if (bannerTimer) {
        clearTimeout(bannerTimer);
        bannerTimer = null;
    }
    if (bannerEl) bannerEl.style.opacity = '0';
    if (fadeEl) fadeEl.style.opacity = '0';
    // Выставить текущий режим отображения и обновить ползунки и кнопки.
    selectedMode = settings.mode;
    modeMessage = 'Режим меняется сразу при выборе.';
    drag = null;
    pressed = null;
    tickSettings(rt);
}
// Закрыть настройки и восстановить старое состояние слоя, видимость объектов и скорость игры. Герой и улики остаются на прежней локации.
function restoreGameSettings(rt) {
    if (pauseSnapshot) {
        const { timeScale, layer, transparent, background, gameUI, controls } = pauseSnapshot;
        pauseSnapshot = null;
        for (const i of controls) i.isVisible = false;
        layer.backgroundColor = background;
        layer.isTransparent = transparent;
        for (const [i, visible] of gameUI) i.isVisible = visible;
        rt.timeScale = timeScale;
    }
    drag = null;
    pressed = null;
    rt.globalVars.PauseState = 0;
}
// Кнопка «Продолжить игру»: сохранить настройки и запросить снятие паузы после текущего прохода событий.
function requestGameResume(rt) {
    if (rt.globalVars.PauseState !== 2) return;
    saveSettings();
    drag = null;
    pressed = null;
    rt.globalVars.PauseState = 3;
}
// Кнопка «В главное меню»: сохранить настройки и запустить переход. Текущее расследование не загружается через главное меню.
function returnFromGameSettings(rt) {
    if (rt.globalVars.PauseState !== 2) return;
    saveSettings();
    drag = null;
    pressed = null;
    rt.globalVars.PauseState = 4;
    // Оставить затемнение до фактической смены сцены.
    if (pauseSnapshot) rt.timeScale = pauseSnapshot.timeScale;
    go(rt, 'Layout_MainMenu');
}
// Общий переход на другую сцену Construct. launchPending защищает от повторного запроса перехода.
function go(rt, layout) {
    if (launchPending) return;
    launchPending = true;
    drag = null;
    pressed = null;
    rt.goToLayout(layout);
}
// Начать завершение сюжетной сцены: остановить диалог и запустить таймер затемнения.
function startOutro() {
    dialogue.active = false;
    cinematicOutro = 0.0001;
}
// Перейти к следующей реплике при нажатии или автопоказе. Для трёх последних специальных реплик вместо обычного перехода начинается завершение сцены.
function nextCut(rt) {
    if (!dialogue.active || cinematicOutro || sceneTime < .25) return;
    if (twCut.active) {
        twCut.active = false;
        twCut.pos = twCut.full.length;
        twCut.shown = twCut.full;
        setText(rt, 'IntroText', twCut.full);
        return;
    }
    const n = dialogue.node;
    if (n.id === 'MEM_003' || n.id === 'DISP_009' || n.id === 'CRIME_003') {
        startOutro();
        return;
    }
    const next = dialogue.next();
    if (next) showCutNode(rt, next);
}

// 12. СМЕНА ЛОКАЦИЙ И КИНОСЦЕНЫ
// При входе настроить точку появления, временное состояние сцены и вступительный диалог.
function enterIntegratedLayout(rt, lay) {
    if (lay === 'Street') enterStreet(rt, currentUI);
    if (lay === 'CyberBar') syncClubLockers(rt);
    // Для обычных переходов использовать точку прибытия со стороны предыдущей локации.
    const arrival = roomArrivals[lay]?.[currentUI];
    if (arrival) inst(rt, 'spr_Player')?.setPosition(...arrival);
    // Возврат с крыши начинается на верхней площадке, а не на земле внутри барьера.
    courtyardStair = null;
    activeSeat = null;
    rt.globalVars.SeatTarget = '';
    if (lay === 'CrimeScene' && currentUI === 'RoofAccess') {
        const movement = inst(rt, 'spr_Player')?.behaviors?.EightDir;
        if (movement) {
            courtyardStair = { entryX: 478, entryFoot: 720, topFoot: 603, moving: false };
            movement.stop();
            movement.isEnabled = false;
        }
    }

    currentUI = lay;
    sceneTime = 0;
    loadingTime = 0;
    bootLineCount = 0;
    setIntroHum(lay === 'Layout_Police');
    drag = null;
    pressed = null;
    launchPending = false;
    cinematicOutro = 0;
    gameAutoTime = 0;
    gameAutoText = '';
    if (lay === 'Layout_Boot') {
        const bar = inst(rt, 'Bar_Fill');
        if (bar) {
            bar.width = 1;
            bar.opacity = 0;
        }
    }
    if (lay === 'Layout_Settings') {
        selectedMode = settings.mode;
        modeMessage = 'Режим меняется сразу при выборе.';
    }
    if (CUT_LAYOUTS.has(lay)) {
        dialogue.start(CUT_START[lay]);
        if (lay !== 'Layout_SystemBoot') {
            showCutNode(rt, dialogue.node);
            setOpacity(rt, 'IntroBlack', 1);
            if (lay === 'Layout_Intro') setOpacity(rt, 'IntroMemoryClear', 0);
        }
        else {
            setText(rt, 'IntroText', '');
            const p = inst(rt, 'IntroProgress');
            if (p) p.width = 1;
        }
    }
    if (GAME_LAYOUTS.has(lay)) {
        archiveCase(rt, 'briefing', 'inspection', 'Дело №04 // исходные сведения', 'Кай жив, но в больнице. Камеры отключили ключом СЛЕД-7. Приказ о деактивации отложен на диагностику. Нужно выяснить, что произошло во дворе.', ['02:15|Покушение на Кая.', '02:42|Аварийный перезапуск СЛЕД-7.', '02:43|СЛЕД-7 активирован в отделе.'].map(x => x.split('|')));
    }
}
// Обновлять вступительную сцену каждый кадр: сообщения загрузки, размытие, помехи, приближение и переходы.
function tickCutscene(rt, lay, dt) {
    // Системная загрузка андроида: новая строка примерно каждые 0,9 секунды, полоса прогресса растёт, через 5,1 секунды открывается отдел полиции.
    if (lay === 'Layout_SystemBoot') {
        const count = Math.min(BOOT_LINES.length, Math.floor(sceneTime / .9) + 1);
        if (count !== bootLineCount) {
            bootLineCount = count;
            playTone(count === 4 ? 300 : 620, count === 4 ? 150 : 750, .075, 'triangle', .06);
        }
        setText(rt, 'IntroText', BOOT_LINES.slice(0, count).map(r =>`${r.type === 'loading_warning' ? '[ !! ]' : '[ OK ]' }  ${r.text }`).join('\n\n'));
        const p = inst(rt, 'IntroProgress');
        if (p) p.width = Math.max(1, 1000 * clamp01(sceneTime / 4.5));
        if (sceneTime >= 5.1) go(rt, 'Layout_Police');
        return;
    }
    const n = dialogue.node;
    // Воспоминание: чёткое изображение постепенно проявляется поверх размытого; небольшое дрожание добавляет эффект сбоя.
    if (lay === 'Layout_Intro') {
        const blur = inst(rt, 'IntroMemoryBlur'), clear = inst(rt, 'IntroMemoryClear');
        if (clear) {
            clear.opacity = clamp01(sceneTime / 3.4);
            clear.x = 960;
            clear.y = 540;
            if (sceneTime > 1 && Math.sin(sceneTime * 2.7) > .97) {
                clear.x += Math.sin(sceneTime * 37) * 5;
                clear.opacity *= .82;
            }
        }
        if (blur) {
            blur.x = 960;
            blur.y = 540;
        }
        // При ошибке памяти усилить дрожание и мерцание, затем запустить выход из сцены.
        if (n?.id === 'MEM_003') {
            const t = dialogue.elapsed;
            const i = clear || blur;
            if (i) {
                i.x = 960 + Math.sin(t * 55) * 14;
                i.y = 540 + Math.cos(t * 37) * 7;
                i.opacity = .25 + .7 * Math.abs(Math.sin(t * 9));
            }
            if (t > 2.2 && !cinematicOutro) startOutro();
        }
    }
    // При первом сообщении на месте происшествия слегка увеличить фон для эффекта приближения.
    if (lay === 'Layout_CrimeScene' && n?.id === 'CRIME_001') {
        const bg = inst(rt, 'IntroCrime');
        if (bg) {
            const z = 1 + Math.min(.045, sceneTime * .015);
            bg.width = 1920 * z;
            bg.height = 1080 * z;
            bg.x = 960;
            bg.y = 540;
        }
    }
    // Финал сцены: затемнить изображение, при необходимости показать название игры, затем перейти к следующему Layout.
    if (cinematicOutro) {
        cinematicOutro += dt;
        setOpacity(rt, 'IntroBlack', clamp01(cinematicOutro / .75));
        if (lay === 'Layout_CrimeScene' && cinematicOutro >= .8) {
            setOpacity(rt, 'IntroBlack', 0);
            setOpacity(rt, 'IntroCrime', 0);
            setOpacity(rt, 'IntroPanel', 0);
            setOpacity(rt, 'IntroText', 0);
            setOpacity(rt, 'IntroSpeaker', 0);
            setOpacity(rt, 'IntroHint', 0);
            setText(rt, 'IntroNotice', 'СЛЕД-7');
            setOpacity(rt, 'IntroNotice', 1);
        }
        if (cinematicOutro >= (lay === 'Layout_CrimeScene' ? 2.2 : 1.0)) go(rt, lay === 'Layout_Intro' ? 'Layout_SystemBoot' : lay === 'Layout_Police' ? 'Layout_CrimeScene' : 'Police');
        return;
    }
    // Печатная машинка для диалогов вступления с озвучкой персонажей.
    if (twCut.active) {
        twCut.pos = Math.min(twCut.full.length, twCut.pos + 76 * dt);
        const idx = Math.floor(twCut.pos);
        const ns = twCut.full.slice(0, idx);
        if (ns !== twCut.shown) {
            twCut.shown = ns;
            setText(rt, 'IntroText', ns);
            twCut.voiceTimer += dt;
            if (twCut.voiceTimer >= 0.06 && twCut.full[idx - 1]?.trim()) {
                twCut.voiceTimer = 0;
                playVoiceBlip(twCut.speaker);
            }
        }
        if (idx >= twCut.full.length) {
            twCut.active = false;
            twCut.shown = twCut.full;
            setText(rt, 'IntroText', twCut.full);
        }
    }
    setOpacity(rt, 'IntroBlack', 1 - clamp01(sceneTime / .85));
    if (dialogue.active) {
        dialogue.elapsed += dt;
        if (settings.auto && !twCut.active && n?.id !== 'POL_007' && dialogue.elapsed >= Math.max(2.2, (n?.text.length || 0) / 17 + 1.2)) nextCut(rt);
    }
}

// 13. РЕЖИМ ЭКРАНА И ЭЛЕМЕНТЫ НАСТРОЕК
// Флаг блокирует повторные запросы fullscreen, пока предыдущий ещё выполняется.
let displayModePending = false;
// Оконный режим занимает доступную область обычного окна; полноэкранный скрывает рамку браузера.
// Браузер разрешает переход в fullscreen только после действия пользователя.
function syncDisplayMode() {
    const actual = globalThis.document?.fullscreenElement ? 1 : 0;
    const changed = settings.mode !== actual;
    settings.mode = actual;
    selectedMode = actual;
    if (changed) saveSettings();
    return actual;
}
function applyDisplayMode(rt, desired) {
    if (displayModePending || ![0, 1].includes(desired)) return;
    const doc = globalThis.document;
    const finish = () => {
        displayModePending = false;
        const actual = syncDisplayMode();
        modeMessage = actual === 1 ? 'Полноэкранный режим включён.' : 'Оконный режим включён.';
    };
    const fail = message => {
        displayModePending = false;
        syncDisplayMode();
        modeMessage = message;
    };
    try {
        if (desired === 0) {
            if (doc.fullscreenElement) {
                displayModePending = true;
                modeMessage = 'Переключение режима…';
                doc.exitFullscreen().then(finish, () => fail('Не удалось выйти из полноэкранного режима.'));
            } else finish();
        } else if (doc.fullscreenElement) finish();
        else if (doc.documentElement.requestFullscreen) {
            displayModePending = true;
            modeMessage = 'Переключение режима…';
            doc.documentElement.requestFullscreen().then(finish, () => fail('Браузер отклонил запрос полноэкранного режима.'));
        }
        else fail('Полноэкранный режим недоступен в этом браузере.');
    } catch {
        fail('Смена режима недоступна в этом окружении.');
    }
}
// Пересчитать позицию мыши на шкале ползунка (x от 850 до 1350) в громкость 0–100%. Применить звук сразу.
function updateSlider(rt, index, x) {
    settings.volumes[index] = clamp01((x - 850) / 500);
    syncAudioSettings();
}
// Обновление экрана настроек: перетаскивание трёх ползунков, цифры процентов, подсветка выбранного режима и кнопок.
function tickSettings(rt) {
    const layerName = rt.layout.name === 'Layout_Settings' ? 'Interface' : (pauseSnapshot?.layer.name || 'UI');
    // Пока левая кнопка мыши удерживается, менять громкость; при отпускании сохранить настройки.
    if (drag !== null) {
        if (rt.objects.Mouse.isMouseButtonDown(0)) updateSlider(rt, drag, rt.objects.Mouse.getMouseX(layerName)); else {
            drag = null;
            saveSettings();
        }
    }
    for (let i = 0; i < 3; i++) {
        const k = tagged(rt, 'Sprite_SliderKnob', 'knob-' + i), v = tagged(rt, 'Text_MusicValue', 'value-' + i);
        if (k) k.x = 850 + settings.volumes[i] * 500;
        if (v) v.text = Math.round(settings.volumes[i] * 100) + '%';
    }
    for (let i = 0; i < 2; i++) buttonState(rt, tagged(rt, 'Sprite_ButtonBack', 'mode-' + i), selectedMode === i);
    for (const r of ['back', 'resume', 'main-menu']) buttonState(rt, tagged(rt, 'Sprite_ButtonBack', r));
    tagText(rt, 'mode-status', modeMessage);
}

// 14. ПОСАДКА ГЕРОЯ И ОБЫЧНЫЕ ДИАЛОГИ
// caseInteraction / openCaseBoard записывают SeatTarget при взаимодействии.
// tick2 проверяет активное окно. Только перечисленные цели переводят героя в сидячую позу.
const conversationSeats = {
    npc_cross: { layout: 'Interrogation', window: 'BoardOpen', x: 960, y: 650, animation: 'Seated' },
    npc_ray: { layout: 'CyberBar', window: 'DialogOpen', x: 542, y: 391, animation: 'SeatedBar' },
    terminal_main: { layout: 'Police', window: 'DialogOpen', x: 960, y: 414, animation: 'SeatedOffice' }
};
let activeSeat = null;
function requestedConversationSeat(rt) {
    const gv = rt.globalVars, seat = conversationSeats[gv.SeatTarget];
    return seat && rt.layout.name === seat.layout && gv[seat.window] === 1 ? seat : null;
}
function updateConversationSeat(rt) {
    const gv = rt.globalVars;
    if (gv.PauseState) return;
    const player = inst(rt, 'spr_Player'), movement = player?.behaviors?.EightDir;
    if (!player || !movement) return;
    const seat = requestedConversationSeat(rt);
    if (activeSeat && !seat) {
        // Возвращаемся к точке подхода к стулу: она была проходимой до посадки.
        // Не включаем коллизию движения внутри стула/барной стойки.
        if (activeSeat.player === player) {
            player.setPosition(...activeSeat.returnPosition);
            player.setAnimation('Idle');
            movement.stop();
            movement.isEnabled = true;
        }
        activeSeat = null;
    }
    if (seat) {
        if (!activeSeat) {
            activeSeat = { player, returnPosition: [player.x, player.y] };
            movement.stop();
            movement.isEnabled = false;
        }
        player.setPosition(seat.x, seat.y);
        if (player.animationName !== seat.animation) player.setAnimation(seat.animation);
    } else if (!gv.DialogOpen && !gv.BoardOpen) gv.SeatTarget = '';
}

// Закрыть обычный диалог; SyncDialogClose синхронизирует кнопку закрытия в ES_Main.
function closeGameDialogue(rt) {
    for (const b of instances(rt, 'txt_Btn')) if (b.instVars.Action === 'Close') b.opacity = 0;
    rt.globalVars.DialogOpen = 0;
    rt.globalVars.SyncDialogClose = 1;
    for (const n of ['ui_Panel', 'txt_Main', 'txt_DialogHint']) setOpacity(rt, n, 0);
    gameAutoTime = 0;
}
// Пробел или Enter: сначала завершить печать текста, затем при следующем нажатии закрыть диалог.
function advanceGameDialogue(rt) {
    if (rt.globalVars.DialogOpen !== 1) return;
    if (twMain.active) {
        skipActiveTypewriters(rt);
        return;
    }
    closeGameDialogue(rt);
}
// Дополнительная логика основной игры: подсказка автодиалога и автоматическое закрытие прочитанной реплики.
function tickGameExtras(rt, dt) {
    const gv = rt.globalVars;
    if (gv.DialogOpen === 1) {
        const hint = inst(rt, 'txt_DialogHint');
        if (hint) hint.text =`[ ПРОБЕЛ — далее | E — авто: ${settings.auto ? 'ВКЛ' : 'ВЫКЛ' } | ESC — закрыть ]`;
        const content = twMain.full || inst(rt, 'txt_Main')?.text || '';
        if (content !== gameAutoText) {
            gameAutoText = content;
            gameAutoTime = 0;
        }
        if (settings.auto && !twMain.active) {
            gameAutoTime += dt;
            if (gameAutoTime >= Math.max(2.2, content.length / 19)) closeGameDialogue(rt);
        }
    } else gameAutoTime = 0;

}

// 15. УЛИЧНАЯ СЦЕНА: ТРАНСПОРТ, СВЕТОФОР И «ЭХО»
// Два встречных потока переиспользуют спрайты машин за границами карты.
// Светофоры показывают сигнал для пешехода. Первый жёлтый освобождает переход перед зелёным; второй предупреждает о смене сигнала.
// Очередь каждой полосы хранится от первой машины к последней.
const streetLanes = [
    { tag: 'street-west', direction: -1, initialX: 1570 },
    { tag: 'street-east', direction: 1, initialX: 220 }
];
const streetVehicleSizes = [
    [355, 153],
    [372, 156],
    [374, 160],
    [416, 166],
    [408, 157],
    [350, 150],
    [405, 165],
    [425, 166]
];
const pedestrianPhases = [
    { frame: 0, end: 7.4, label: 'КРАСНЫЙ — ЖДИТЕ', stopTraffic: false },
    { frame: 1, end: 8.8, label: 'ЖЁЛТЫЙ — ПРИГОТОВЬТЕСЬ', stopTraffic: true },
    { frame: 2, end: 15.3, label: 'ЗЕЛЁНЫЙ — МОЖНО ИДТИ', stopTraffic: true },
    { frame: 1, end: 17.3, label: 'ЖЁЛТЫЙ — ЗАВЕРШИТЕ ПЕРЕХОД', stopTraffic: true }
];
let leavingPolice = false;
let crossingTime = 0;
let pedestrianSignals = [];

// Независимый перемешанный набор из восьми моделей для каждой полосы.
// Сохраняем следующую модель заранее: её ширина нужна при расчёте безопасного интервала.
function nextStreetModel(lane) {
    if (!lane.models.length) {
        lane.models = streetVehicleSizes.map((_, i) => i);
        for (let i = lane.models.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [lane.models[i], lane.models[j]] = [lane.models[j], lane.models[i]];
        }
        // Не повторять последнюю машину предыдущего набора подряд.
        const last = lane.models.length - 1;
        if (lane.models[last] === lane.lastModel) {
            const j = Math.floor(Math.random() * last);
            [lane.models[last], lane.models[j]] = [lane.models[j], lane.models[last]];
        }
    }
    return lane.models.pop();
}
// Выдать свободный спрайт из пула, задать модель/размер и добавить в конец очереди.
function spawnStreetVehicle(lane, x, initial = false) {
    const car = lane.available.pop();
    const model = lane.next;
    const [width, height] = streetVehicleSizes[model];
    if (!car) return;
    car.animationFrame = model + (lane.direction < 0 ? streetVehicleSizes.length : 0);
    car.width = width;
    car.height = height;
    car.x = x;
    car.isVisible = true;
    const cruise = 565 + Math.random() * 110;
    lane.queue.push({ car, cruise, speed: initial ? cruise : Math.max(470, cruise - 65) });
    lane.lastModel = model;
    lane.next = nextStreetModel(lane);
    // В плотном потоке периодически остаётся более длинный просвет.
    lane.wait = .82 + Math.random() * .55 + (Math.random() < .21 ? .35 : 0);
}

// На улице нет листа ES_Main и объектов прошлого. Повторяем только режим памяти,
// его визуальный эффект и штатные скорости перегрева/охлаждения.
let streetOverloadTime = 0;
function resetStreetMemory(rt) {
    rt.globalVars.GameMode = 'Normal';
    rt.globalVars.MemoryHeat = 0;
    streetOverloadTime = 0;
    setOpacity(rt, 'fx_MemoryOverlay', 0);
}
function toggleStreetMemory(rt) {
    if (launchPending || rt.globalVars.PauseState) return;
    const gv = rt.globalVars;
    gv.GameMode = gv.GameMode === 'Memory' ? 'Normal' : 'Memory';
    streetOverloadTime = 0;
    setOpacity(rt, 'fx_MemoryOverlay', gv.GameMode === 'Memory' ? 1 : 0);
}
function tickStreetMemory(rt, dt) {
    const gv = rt.globalVars;
    streetOverloadTime = Math.max(0, streetOverloadTime - dt);
    if (gv.GameMode === 'Memory') {
        gv.MemoryHeat += 14 * dt;
        if (gv.MemoryHeat >= 100) {
            gv.GameMode = 'Normal';
            gv.MemoryHeat = 98;
            streetOverloadTime = 2.5;
        }
    } else gv.MemoryHeat = Math.max(0, gv.MemoryHeat - 25 * dt);
    setOpacity(rt, 'fx_MemoryOverlay', gv.GameMode === 'Memory' ? 1 : 0);
    return gv.GameMode === 'Memory' ? ' | ЭХО: ' + Math.floor(gv.MemoryHeat) + '%' :
    streetOverloadTime > 0 ? ' | ПЕРЕГРЕВ: ' + Math.ceil(gv.MemoryHeat) + '%' : '';
}
// Подготовить обе полосы и режим памяти заново при входе на улицу.
function enterStreet(rt, from) {
    resetStreetMemory(rt);
    const player = inst(rt, 'spr_Player');
    leavingPolice = from === 'Police';
    if (from === 'CrimeScene') player.setPosition(1055, 874);
    else if (leavingPolice) player.setPosition(481, 272);
    crossingTime = 0;
    pedestrianSignals = instances(rt, 'spr_PedestrianSignal');
    const sprites = instances(rt, 'spr_StreetTraffic');
    for (const lane of streetLanes) {
        lane.available = sprites.filter(car => car.hasTag(lane.tag));
        lane.queue = [];
        lane.models = [];
        lane.lastModel = -1;
        lane.next = nextStreetModel(lane);
        for (const car of lane.available) {
            car.isVisible = false;
            car.x = lane.direction > 0 ? -2500 : 4420;
        }
        spawnStreetVehicle(lane, lane.initialX, true);
    }
}

// Движение потока: ограничиваем продвижение стоп-линией и расстоянием до передней машины.
// Проверка столкновения учитывает старое и новое положение машины за один кадр.
function tickStreetTraffic(player, dt, stopAtCrossing) {
    const top = player.y + 24, bottom = player.y + 44;
    for (const lane of streetLanes) {
        const { direction, queue } = lane;
        const entryX = direction > 0 ? -235 : 2155;
        lane.wait -= dt;
        const tail = queue[queue.length - 1]?.car;
        const requiredGap = (streetVehicleSizes[lane.next][0] + (tail?.width ?? 0)) / 2 + 42;
        if (lane.wait <= 0 && lane.available.length && (!tail || (tail.x - entryX) * direction >= requiredGap))
        spawnStreetVehicle(lane, entryX);

        let ahead = null;
        for (const vehicle of queue) {
            const { car } = vehicle;
            const oldX = car.x, halfWidth = car.width / 2;
            const stopLine = direction > 0 ? 924 - halfWidth : 1190 + halfWidth;
            const distanceToLine = (stopLine - oldX) * direction;
            const speed = Math.min(vehicle.cruise, vehicle.speed + 1250 * dt);
            let advance = speed * dt;
            if (stopAtCrossing && distanceToLine >= -.001)
            advance = Math.min(advance, Math.max(0, distanceToLine));
            if (ahead) {
                const gap = (ahead.x - oldX) * direction - (ahead.width / 2 + halfWidth + 38);
                advance = Math.min(advance, Math.max(0, gap));
            }
            car.x = oldX + direction * advance;
            vehicle.speed = advance / dt;
            ahead = car;
            // Считаем столкновение по всей области, которую проехала движущаяся машина за кадр.
            const laneTop = car.y - car.height * .23, laneBottom = car.y + car.height * .43;
            if (advance > 0 && top <= laneBottom && bottom >= laneTop &&
            player.x + 28 >= Math.min(oldX, car.x) - halfWidth * .86 &&
            player.x - 28 <= Math.max(oldX, car.x) + halfWidth * .86)
            return true;
        }
        // Передняя машина может уйти за край, освободив спрайт для следующего заезда.
        while (queue.length && (queue[0].car.x - 960) * direction > 1200) {
            const car = queue.shift().car;
            car.isVisible = false;
            car.x = direction > 0 ? -2500 : 4420;
            lane.available.push(car);
        }
    }
    return false;
}

// Глубину определяет точка опоры, а не центр большого спрайта.
function sortStreetDepth(rt, player) {
    const depth = new Map([[player, player.y + 42]]);
    for (const signal of pedestrianSignals) depth.set(signal, signal.y + signal.height / 2);
    for (const lane of streetLanes)
    for (const { car } of lane.queue) depth.set(car, car.y + car.height * .43);
    rt.sortZOrder(depth.keys(), (a, b) => depth.get(a) - depth.get(b));
}

// Сортировка стоящих персонажей по точке опоры (Y), а не по голове.
// Смещения подобраны по нижней границе непрозрачных пикселей спрайтов;
// у танцоров используем постоянную опору, чтобы кадры танца не меняли слой.
// Сортируются только перечисленные персонажи и герой: фон, передние стены,
// лестничные перила, дождь и «Эхо» остаются в своём порядке.
const characterDepthTypes = {
    Police: [['npc_Officer', 40]],
    CrimeScene: [['npc_Smoker', 44]],
    CyberBar: [['npc_Dancer1', 30], ['npc_Dancer2', 24]]
};
function updateCharacterDepth(rt) {
    const types = characterDepthTypes[rt.layout.name];
    if (!types) return;
    const player = inst(rt, 'spr_Player');
    if (!player) return;
    const depth = new Map([[player, player.y + 44]]);
    for (const [type, footOffset] of types) {
        for (const npc of instances(rt, type)) depth.set(npc, npc.y + footOffset);
    }
    if (depth.size > 1) {
        // При одинаковой Y устойчивый порядок по UID предотвращает мерцание.
        rt.sortZOrder(depth.keys(), (a, b) => depth.get(a) - depth.get(b) || a.uid - b.uid);
    }
}

// 16. ЛЕСТНИЦА ВО ДВОРЕ
// Марш и верхняя площадка имеют собственные правила движения и маски глубины.
// Г-образная область коллизии отделяет пространство за лестницей от правого входа.
let courtyardStair = null;
const stairFootOffset = 44;
const stairTopX = 295, stairBottomX = 432, stairExitX = 478;
const stairMinFoot = 558, stairMaxFoot = 620;
const stairClamp = (n, min, max) => Math.max(min, Math.min(max, n));
function stairFootY(x, state) {
    // Вход имеет всю высоту правого торца марша. Сохраняем выбранную дорожку:
    // движение влево/вверх не должно сначала тянуть героя вниз к одной фиксированной точке.
    if (x >= stairBottomX) return state.entryFoot;
    const t = stairClamp((x - stairTopX) / (stairBottomX - stairTopX), 0, 1);
    return state.topFoot + (state.entryFoot - state.topFoot) * t;
}
function guideCourtyardStair(rt, player, movement, keyboard) {
    const key = (letter, arrow) => keyboard.isKeyDown(letter) || keyboard.isKeyDown(arrow);
    const left = key('KeyA', 'ArrowLeft'), right = key('KeyD', 'ArrowRight');
    const up = key('KeyW', 'ArrowUp'), down = key('KeyS', 'ArrowDown');
    const foot = player.y + stairFootOffset;
    const gv = rt.globalVars;
    const frozen = gv.DialogOpen || gv.BoardOpen || gv.CaseSolved;
    if (!courtyardStair) {
        // x >= 460: опора находится справа от торца x=432 (полуширина коллизии ног 28).
        // Из-за лестницы W/S не активируют марш. Сначала обходим угол справа, затем A.
        if (frozen || !left || right || down || player.x < 459.5 || player.x > stairExitX || foot < 650 || foot > 765.5) return false;
        courtyardStair = { entryX: stairExitX, entryFoot: foot, topFoot: stairClamp(foot - 110, stairMinFoot, stairMaxFoot), moving: false };
        movement.stop();
        movement.isEnabled = false;
    }
    const state = courtyardStair;
    const dt = Math.max(.001, Math.min(rt.dt || .016, .05));
    let x = player.x, y = foot;
    if (!frozen) {
        const h = Number(right) - Number(left), v = Number(down) - Number(up);
        if (x > stairTopX) {
            // На марше A/W ведут вверх-влево; D/S — вниз-вправо.
            const dir = h || v;
            if (dir) {
                const slope = x < stairBottomX ? (state.entryFoot - state.topFoot) / (stairBottomX - stairTopX) : 0;
                x = stairClamp(x + dir * 285 * dt / Math.hypot(1, slope), stairTopX, state.entryX);
                y = stairFootY(x, state);
            }
        } else if (h) {
            // На площадке горизонтальное движение снова свободное. При входе на марш
            // с площадки сохраняем фактическое положение ног, чтобы не было скачка по Y.
            x = stairClamp(x + h * 285 * dt, 138, state.entryX);
            if (x > stairTopX) {
                state.topFoot = stairClamp(foot, stairMinFoot, stairMaxFoot);
                y = stairFootY(x, state);
            }
            else if (v) y = stairClamp(foot + v * 180 * dt, stairMinFoot, stairMaxFoot);
        } else if (v) {
            // W после подъёма упирается в стену; не превращается в движение влево.
            // S на верхнем торце возвращает на марш, с остальной площадки — только до края.
            if (v > 0 && x >= stairTopX - .01 && foot >= state.topFoot - .01) {
                state.topFoot = stairClamp(foot, stairMinFoot, stairMaxFoot);
                x = Math.min(state.entryX, stairTopX + 285 * dt / Math.hypot(1, (state.entryFoot - state.topFoot) / (stairBottomX - stairTopX)));
                y = stairFootY(x, state);
            } else y = stairClamp(foot + v * 180 * dt, stairMinFoot, stairMaxFoot);
        }
    }
    const vx = (x - player.x) / dt, vy = (y - foot) / dt;
    player.setPosition(x, y - stairFootOffset);
    movement.setVector(vx, vy);
    state.moving = Math.abs(vx) + Math.abs(vy) > 1;
    if (x >= state.entryX - .01 && vx > 0) {
        courtyardStair = null;
        movement.stop();
        movement.isEnabled = true;
    }
    return true;
}
// На земле ступени непрозрачны. На самих ступенях нет переднего диагонального
// спрайта: кадр 1 содержит только настоящие горизонтальные перила площадки.
function updateCourtyardStairDepth(rt) {
    const player = inst(rt, 'spr_Player'), rail = inst(rt, 'spr_StairForeground');
    if (!player || !rail) return;
    const onStair = !!courtyardStair, foot = player.y + stairFootOffset;
    const frame = onStair ? 1 : 0;
    if (rail.animationFrame !== frame) rail.animationFrame = frame;
    // Внизу перед конструкцией и на диагональном марше маска не перекрывает героя.
    rail.isVisible = onStair ? player.x < stairTopX : player.x < 480 && foot < 766;
    if (onStair && !rt.globalVars.PauseState) {
        const name = courtyardStair.moving ? 'Walk' : 'Idle';
        if (player.animationName !== name) player.setAnimation(name);
    }
}

// 17. ПЕРЕКРЫТИЕ ГЕРОЯ ПЕРЕДНЕЙ СТЕНОЙ КЛУБА
// Передняя стена — отдельный вырез фона. Видимость зависит от точки опоры героя,
// чтобы персонаж мог заходить за стену служебной комнаты, не проходя сквозь неё.
function updateClubRoomDepth(rt) {
    const player = inst(rt, 'spr_Player'), wall = inst(rt, 'spr_ClubRoomForeground');
    if (!player || !wall) return;
    const foot = player.y + 44;
    const base = player.x >= 1658 ? 610 : 575;
    wall.isVisible = player.x >= 1420 && foot < base;
}

// Проверка входа опорной точки игрока (смещение +34 по Y) в порог.
function insideStreetPortal(player, portal) {
    return portal && Math.abs(player.x - portal.x) < portal.width / 2 &&
    Math.abs(player.y + 34 - portal.y) < portal.height / 2;
}

// Обновить фазу светофора и движение машин; столкновение сразу фиксирует финал №5.
// Пока герой автоматически выходит из полиции, ручное движение не перехватывает маршрут.
function tickStreet(rt, dt) {
    const player = inst(rt, 'spr_Player');
    if (!player || launchPending) return;
    crossingTime = (crossingTime + dt) % pedestrianPhases[pedestrianPhases.length - 1].end;
    const phase = pedestrianPhases.find(item => crossingTime < item.end);
    for (const signal of pedestrianSignals) {
        if (!signal.hasTag('signal-back') && signal.animationFrame !== phase.frame) signal.animationFrame = phase.frame;
    }
    tickStreetMemory(rt, dt);
    updateCaseHud(rt);
    if (tickStreetTraffic(player, dt, phase.stopTraffic)) {
        player.behaviors.EightDir.stop();
        rt.globalVars.CaseSolved = 5;
        recordEnding(5);
        go(rt, 'Layout_StreetEnding');
        return;
    }
    sortStreetDepth(rt, player);
    const movement = player.behaviors.EightDir;
    player.setAnimation(movement.speed > 20 ? 'Walk' : 'Idle');
    if (leavingPolice) {
        if (player.y < 360) movement.simulateControl('down');
        else {
            movement.stop();
            leavingPolice = false;
        }
        return;
    }
    tryEnterRoom(rt, 'Street');
}

// 18. ПЕРЕХОДЫ МЕЖДУ ЛОКАЦИЯМИ
// roomArrivals задаёт точки появления для конкретных направлений перехода.
// Сам переход запускается при попадании точки опоры игрока в порог.
const roomArrivals = {
    "Police": { "Interrogation": [282, 538], "Street": [960, 634] },
    "Interrogation": { "Police": [1617, 604] },
    "CrimeScene": { "Street": [600, 262], "RoofAccess": [270, 559], "CyberBar": [1746, 587] },
    "RoofAccess": { "CrimeScene": [1405, 656] },
    "CyberBar": { "CrimeScene": [446, 899] }
};
function tryEnterRoom(rt, layout) {
    const gv = rt.globalVars;
    if (launchPending || gv.PauseState || gv.DialogOpen || gv.BoardOpen || gv.CaseSolved) return false;
    const player = inst(rt, 'spr_Player');
    if (!player) return false;
    const portal = instances(rt, 'obj_Door').find(door => door.hasTag('room-threshold') && insideStreetPortal(player, door));
    if (!portal) return false;
    // Вход во двор/клуб — через противоположные стороны общего тамбура.
    // Удержание W после входа в клуб ведёт в зал, а S после выхода — во двор.
    // Случайное касание порога в обратном направлении не вызывает переход.
    const destination = portal.instVars.TargetLayout;
    if ((layout === 'CrimeScene' && destination === 'CyberBar') || (layout === 'CyberBar' && destination === 'CrimeScene')) {
        const keyboard = rt.keyboard || rt.objects.Keyboard;
        const up = keyboard.isKeyDown('KeyW') || keyboard.isKeyDown('ArrowUp');
        const down = keyboard.isKeyDown('KeyS') || keyboard.isKeyDown('ArrowDown');
        if (layout === 'CrimeScene' ? !up || down : !down || up) return false;
    }
    if (layout === 'CrimeScene' && portal.instVars.TargetLayout === 'RoofAccess' && !courtyardStair) return false;
    go(rt, portal.instVars.TargetLayout);
    return true;
}

// 19. ДОСТУПНОСТЬ ВЗАИМОДЕЙСТВИЙ
// Проверяем пересечение отрезка от игрока к объекту с прямоугольными стенами.
function blockedInteraction(x, y, targetX, targetY, walls, ignoredUIDs = []) {
    const dx = targetX - x, dy = targetY - y;
    for (const wall of walls) {
        if (ignoredUIDs.includes(wall.uid)) continue;
        const left = wall.x - wall.width / 2 + .5, right = wall.x + wall.width / 2 - .5;
        const top = wall.y - wall.height / 2 + .5, bottom = wall.y + wall.height / 2 - .5;
        if (!dx && (x < left || x > right) || !dy && (y < top || y > bottom)) continue;
        const tx1 = dx ? (left - x) / dx : -Infinity, tx2 = dx ? (right - x) / dx : Infinity;
        const ty1 = dy ? (top - y) / dy : -Infinity, ty2 = dy ? (bottom - y) / dy : Infinity;
        if (Math.max(0, Math.min(tx1, tx2), Math.min(ty1, ty2)) <=
        Math.min(1, Math.max(tx1, tx2), Math.max(ty1, ty2))) return true;
    }
    return false;
}

// Коллизия стула или ног самого собеседника не перекрывает разговор с ним.
// Стены, чужие коллизии и прочие препятствия по-прежнему проверяются.
const interactionOwnWalls = {
    npc_cross: [69], terminal_main: [26], npc_mark: [2001600],
    npc_ray: [2000923], npc_victor: [2001601], npc_leo: [2001602]
};
// Открытые шкафчики хранятся отдельно от улик и остаются открытыми между посещениями.
const openedClubLockers = new Set();
function syncClubLockers(rt) {
    if (rt.layout.name !== 'CyberBar') return;
    // Если контракт уже найден, его шкафчик обязательно должен быть открыт.
    if (hasCase(rt.globalVars, 'clue_contract')) openedClubLockers.add('locker_4');
    for (const sprite of instances(rt, 'spr_ClubLockerOpen')) {
        const n = [1, 2, 3, 4].find(i => sprite.hasTag('locker-' + i));
        if (n) sprite.isVisible = openedClubLockers.has('locker_' + n);
    }
    const clue = instances(rt, 'obj_Interactable').find(i => i.instVars.ID === 'clue_contract');
    if (clue) {
        clue.isVisible = openedClubLockers.has('locker_4');
        clue.opacity = hasCase(rt.globalVars, 'clue_contract') ? .45 : 1;
    }
}
// Выбрать ближайший шкафчик по X, включая уже открытые пустые шкафчики.
// Это не позволяет соседнему шкафчику перехватить E; по Y требуется близкий подход.
function nearbyClubLocker(objects, x, y) {
    let nearest = null, best = Infinity;
    for (const item of objects) {
        const v = item.instVars;
        if (v.ObjType !== 'Locker') continue;
        const dx = Math.abs(x - v.UseX);
        if (dx < best) {
            best = dx;
            nearest = v;
        }
    }
    return nearest && best <= 27 && Math.abs(y - nearest.UseY) <= 12 ? nearest.ID : null;
}
// E доступна только ближайшей подходящей цели: режим памяти, радиус, линия видимости
// и правила шкафчиков обязательны. InReach читает лист событий для подсказки.
function updateInteractionTarget(rt) {
    const player = inst(rt, 'spr_Player');
    const objects = instances(rt, 'obj_Interactable');
    if (!player || !objects.length) return;
    const x = player.x, y = player.y + 34;
    const club = rt.layout.name === 'CyberBar';
    if (club) syncClubLockers(rt);
    const locker = club ? nearbyClubLocker(objects, x, y) : null;
    const walls = instances(rt, 'obj_Wall'), mode = rt.globalVars.GameMode;
    let nearest = null, best = Infinity;
    for (const item of objects) {
        const v = item.instVars;
        if (v.ReqMode !== mode) continue;
        if (club) {
            if (v.ObjType === 'Locker' && (v.ID !== locker || openedClubLockers.has(v.ID))) continue;
            if (v.ID === 'clue_contract' && (locker !== 'locker_4' || !openedClubLockers.has('locker_4'))) continue;
        }
        const dx = v.UseX - x, dy = v.UseY - y, dist = dx * dx + dy * dy;
        if (dist >= best || dist > v.UseRadius * v.UseRadius) continue;
        if (blockedInteraction(x, y, v.UseX, v.UseY, walls, interactionOwnWalls[v.ID] || [])) continue;
        nearest = item;
        best = dist;
    }
    for (const item of objects) {
        const ready = item === nearest ? 1 : 0;
        if (item.instVars.InReach !== ready) item.instVars.InReach = ready;
    }
}

// 20. ДИСПЕТЧЕР ИГРОВЫХ КАДРОВ
// По имени активной сцены вызывает только нужный обработчик.
function integratedTick(rt) {
    const lay = rt.layout?.name;
    if (!lay) return;
    updateMusicMood(rt);
    if (lay !== currentUI) enterIntegratedLayout(rt, lay);
    // Во время паузы обновлять лишь настройки, не продвигать сюжетные и игровые таймеры.
    if (rt.globalVars.PauseState) {
        if (rt.globalVars.PauseState === 2) tickSettings(rt);
        return;
    }
    // В обычной игре прибавить время кадра и обновить загрузку, меню, вступление или основную игровую часть.
    const dt = rt.dt || .016;
    sceneTime += dt;
    if (lay === 'Layout_Boot') {
        loadingTime += dt;
        const p = inst(rt, 'Bar_Fill'), o = inst(rt, 'Bar_Outline');
        if (p && o) {
            p.opacity = 1;
            p.width = Math.max(1, o.width * clamp01(loadingTime / 2.5));
        }
        if (loadingTime >= 3) go(rt, 'Layout_MainMenu');
    }
    else if (lay === 'Layout_MainMenu') {
        for (const n of ['Sprite_ButtonNewGame', 'Sprite_ButtonSettings', 'Sprite_ButtonExit']) buttonState(rt, inst(rt, n));
    }
    else if (lay === 'Layout_ExitConfirm') {
        for (const n of ['Sprite_ButtonBack', 'Sprite_ButtonExit']) buttonState(rt, inst(rt, n));
    }
    else if (lay === 'Layout_StreetEnding') buttonState(rt, inst(rt, 'Sprite_ButtonBack'));
    else if (lay === 'Layout_Settings') tickSettings(rt);
    else if (CUT_LAYOUTS.has(lay)) tickCutscene(rt, lay, dt);
    else if (lay === 'Street') tickStreet(rt, dt);
    else if (GAME_LAYOUTS.has(lay) && !tryEnterRoom(rt, lay)) {
        updateCaseHud(rt);
        updateInteractionTarget(rt);
        tickGameExtras(rt, dt);
        if (rt.globalVars.BoardOpen) refreshCaseBoard(rt);
    }
}

// 21. ОБРАБОТКА МЫШИ
// Определить роль видимой кнопки под указателем, а не её текстовую подпись.
function hitRole(rt, e) {
    const lay = rt.layout.name;
    if (lay === 'Layout_StreetEnding' && pointerOver(rt, inst(rt, 'Sprite_ButtonBack'), e)) return 'return-menu';
    if (lay === 'Layout_MainMenu') return ['Sprite_ButtonNewGame', 'Sprite_ButtonSettings', 'Sprite_ButtonExit'].find(n => pointerOver(rt, inst(rt, n), e));
    if (lay === 'Layout_ExitConfirm') return ['Sprite_ButtonBack', 'Sprite_ButtonExit'].find(n => pointerOver(rt, inst(rt, n), e));
    if (lay === 'Layout_Settings' || rt.globalVars.PauseState === 2) return ['mode-0', 'mode-1', 'back', 'resume', 'main-menu'].find(r => pointerOver(rt, tagged(rt, 'Sprite_ButtonBack', r), e));
    if (rt.globalVars.PauseState) return null;
    if (GAME_LAYOUTS.has(lay)) {
        const gv = rt.globalVars;
        if (gv.DialogOpen || gv.BoardOpen) {
            const b = instances(rt, 'txt_Btn').find(i => i.opacity > .5 && ((gv.DialogOpen && i.instVars.Action === 'Close') || (gv.BoardOpen && i.instVars.Action !== 'Close')) && pointerOver(rt, i, e));
            return b ? 'case:' + b.instVars.Action + ':' + b.instVars.Target : null;
        }
    }
    if (CUT_LAYOUTS.has(lay) && lay !== 'Layout_SystemBoot') return 'cut-next';
    return null;
}
// Начало клика: если нажали ползунок, начать регулировку; иначе запомнить нажатую кнопку.
function onIntegratedDown(rt, e) {
    if (e.button !== 0) return;
    if (rt.layout.name === 'Layout_Settings' || rt.globalVars.PauseState === 2) for (let i = 0; i < 3; i++) {
        const t = tagged(rt, 'Sprite_SliderTrack', 'track-' + i), k = tagged(rt, 'Sprite_SliderKnob', 'knob-' + i);
        if (pointerOver(rt, t, e) || pointerOver(rt, k, e)) {
            drag = i;
            updateSlider(rt, i, t.layer.cssPxToLayer(e.clientX, e.clientY)[0]);
            pressed = null;
            return;
        }
    }
    pressed = hitRole(rt, e);
}
// Конец клика: выполнить действие только если мышь отпущена над той же кнопкой. Это предотвращает случайные нажатия при перетаскивании.
function onIntegratedUp(rt, e) {
    if (e.button !== 0) return;
    if (drag !== null) {
        drag = null;
        saveSettings();
        return;
    }
    const r = hitRole(rt, e), previous = pressed;
    pressed = null;
    if (!r || r !== previous || launchPending) return;
    const lay = rt.layout.name;
    // Главное меню: новая игра, настройки или подтверждение выхода.
    if (r.startsWith('case:')) {
        caseButton(rt, r.slice(5));
        return;
    }
    if (lay === 'Layout_MainMenu') {
        if (r === 'Sprite_ButtonNewGame') {
            resetInvestigation(rt);
            go(rt, 'Layout_Intro');
        }
        if (r === 'Sprite_ButtonSettings') go(rt, 'Layout_Settings');
        if (r === 'Sprite_ButtonExit') go(rt, 'Layout_ExitConfirm');
        // Экран подтверждения выхода: вернуться назад либо попытаться закрыть окно браузера.
    } else if (lay === 'Layout_ExitConfirm') {
        if (r === 'Sprite_ButtonBack') go(rt, 'Layout_MainMenu'); else {
            globalThis.close?.();
            if (!globalThis.closed) {
                const texts = instances(rt, 'Text_Settings');
                if (texts.length) texts[0].text = 'Закройте вкладку браузера для выхода.';
            }
        }
        // Настройки: немедленная смена режима, выход из обычных настроек, продолжение игры или возврат в главное меню.
    } else if (lay === 'Layout_Settings' || rt.globalVars.PauseState === 2) {
        if (r.startsWith('mode-')) {
            applyDisplayMode(rt, Number(r.slice(-1)));
        }
        else if (r === 'back') {
            saveSettings();
            go(rt, 'Layout_MainMenu');
        }
        else if (r === 'resume') requestGameResume(rt); else if (r === 'main-menu') returnFromGameSettings(rt);
    } else if (r === 'return-menu') go(rt, 'Layout_MainMenu'); else if (r === 'cut-next') nextCut(rt);
}

// 22. ДАННЫЕ РАССЛЕДОВАНИЯ И СЦЕНАРИЙ
// CASE_RECORDS хранит названия/описания целей и отдельные реплики интерфейса.
// Тексты объектов Construct также могут быть источником отображаемой реплики.
const CASE_RECORDS = {
    "board_evidence": [
        "Детективная доска (сопоставить улики)",
        "Сопоставь улики и сделай выводы. Решение можно принять позже."
    ],
    "terminal_main": [
        "Сесть за рабочий терминал СЛЕД-7",
        "Дело №04. Кай в реанимации. В 02:25 патруль доставил СЛЕД-7 в отдел на диагностику. Деактивация отложена."
    ],
    "clue_log": [
        "Журнал доступа №04",
        "В 02:14 камеры Сектора 4 отключили с помощью служебного ключа СЛЕД-7. Запрос пришёл не от андроида, а с ретранслятора на крыше."
    ],
    "npc_mark": [
        "Напарник Марк (Поговорить)",
        "МАРК: «Мы с тобой не первый год работаем. Не верю, что ты мог пристрелить человека. Но камеры отключили твоим ключом, и это серьёзно. Найди доказательства своей невиновности. Иначе мне придётся выполнить приказ о твоей деактивации»."
    ],
    "mem_office": [
        "Эхо взлома сервера (02:14)",
        "ЭХО: на сервер поступает запрос с моим ключом. Сигнал идёт с крыши Сектора 4. Кто именно его отправляет, не видно."
    ],
    "npc_cross": [
        "Сесть и начать допрос Кросса",
        "КРОСС: «И ты меня допрашиваешь? Это ведь на тебя дело завели. Ну, спрашивай»."
    ],
    "inspect_interrog_term": [
        "Терминал протокола допроса",
        "Кросс — посредник, работает на Aegis. Замечен с Каем возле клуба в 02:05. В 02:30 в этой же комнате проводилась диагностика СЛЕД-7."
    ],
    "mem_wipe": [
        "Эхо диагностики (02:30)",
        "ЭХО: техник в полицейской форме подключает кабель к моему визору. «Оставшиеся записи тоже сотри». Лицо неразличимо. Значит, после сбоя кто-то вмешался в память ещё раз."
    ],
    "clue_casing": [
        "Гильза Aegis",
        "У мусорного бака найдена гильза с эмблемой Aegis в виде щита и номером заводской партии. Такие боеприпасы не входят в обычные поставки полиции."
    ],
    "clue_phone": [
        "Разбитый дата-фон Кая",
        "Сообщение от имени СЛЕД-7, 02:10: «Меняем место встречи. Жду во дворе. Принеси данные». Сообщение прошло через ретранслятор на крыше. Ответ Кая: «Уже иду»."
    ],
    "inspect_panel": [
        "Настенный терминал камер",
        "Камеры отключены в 02:14. Сигнал поступил со стороны крыши."
    ],
    "inspect_body": [
        "Меловой контур — место ранения Кая",
        "Здесь упал Кай. Его увезли в больницу."
    ],
    "npc_victor": [
        "Курящий рабочий Виктор (Поговорить)",
        "ВИКТОР: «Я тогда на перекур вышел. Услышал хлопок. Кто-то метнулся от мусорного бака к лестнице. Лица не разглядел — темно было. Кажется, на куртке что-то красное.\nА потом тебя увидел. Ты возле стены лежал, не двигался. Думал, сдох»."
    ],
    "npc_leo": [
        "Курящий посетитель Лео (Поговорить)",
        "ЛЕО: «Кай? Видел его сегодня в „Неоне“. Нервный был, всё на вход оглядывался. С кем разговаривал — не знаю.\nСлушай, не хочу в это лезть. Спроси Рэя, он за стойкой был. Только не говори, что я тебя послал»."
    ],
    "clue_memory": [
        "Вспышка памяти: неизвестный стрелок",
        "ЭХО: фигура у бака с красной нашивкой в виде щита, вспышка выстрела. Я у стены; на визоре мелькает предупреждение о внешней команде. Лицо стрелка неразличимо. Запись неполная."
    ],
    "mem_victim": [
        "Призрак курьера (02:15)",
        "ЭХО: Кай держит чемодан с данными. «Ты же сам написал…» — раздаётся выстрел. Чемодан падает; чья-то рука подхватывает его. Лица не видно. Дальше запись обрывается."
    ],
    "mem_sled": [
        "Сбой памяти СЛЕД-7 (02:16)",
        "ЭХО: я пытаюсь вызвать помощь. Связь с дроном пропадает, визор гаснет от ЭМИ. Следующий фрагмент памяти отсутствует."
    ],
    "clue_drone": [
        "Чёрный ящик сбитого дрона",
        "В 02:14 модуль управления внутри СЛЕД-7 принял неизвестный сигнал с крыши. В 02:16 поступила повторная команда, затем ЭМИ вывел дрон из строя. Запись уцелела в чёрном ящике."
    ],
    "inspect_dish": [
        "Спутниковый ретранслятор",
        "Антенна направлена во двор. На консоли сохранились следы недавнего подключения."
    ],
    "mem_coord": [
        "Эхо координатора на крыше (02:14)",
        "ЭХО: из памяти консоли — «Камеры отключены. Ждите сигнала». Остальные слова потеряны. Кто говорит, неясно."
    ],
    "mem_roofboots": [
        "Следы наблюдателя на крыше",
        "ЭХО: фрагмент с датчика движения — человек у консоли, затем у перил. Лица не видно. На кровле остались следы ботинок."
    ],
    "clue_contract": [
        "Контракт Aegis",
        "Закрытое приложение к контракту Aegis: «Перехватить носитель. Скомпрометировать полицейский ключ». Ниже — поставка модулей удалённого управления по проекту «Затмение» и номер партии боеприпасов."
    ],
    "npc_ray": [
        "Сесть у стойки и поговорить с Рэем",
        "РЭЙ: «Кай пришёл около двух. Заказал выпивку, но даже не притронулся. Всё ждал кого-то.\nПотом появился ещё один. Не местный. Прошёл к служебному помещению, хотя посторонним туда нельзя. Если собираешься туда заглянуть — я ничего не видел»."
    ],
    "mem_deal": [
        "Встреча Кая в кабинке (01:55)",
        "ЭХО: микрофон у кабинки записал голос Кая: «У меня копия. Отдам её следователю. На него можно положиться». Остальной разговор потерян."
    ]
};
// Шесть основных улик считаются в HUD; три вывода и показания Кросса учитываются отдельно.
// Порядок массивов CLUE_IDS/THOUGHT_IDS соответствует кнопкам 1–6 и 7–9.
const CLUE_IDS = ['clue_log', 'clue_casing', 'clue_phone', 'clue_memory', 'clue_drone', 'clue_contract'];
const THOUGHT_IDS = ['thought_trap', 'thought_aegis', 'thought_emp'];
const CASE_THOUGHTS = {
    "thought_trap": [
        "Ловушка на моё имя",
        "Кто-то использовал моё имя, чтобы выманить Кая. Отключение камер моим ключом могло быть частью подставы."
    ],
    "thought_aegis": [
        "След Aegis",
        "Улики указывают на связь Aegis с покушением. Пока это версия, а не доказанная вина конкретного человека."
    ],
    "thought_emp": [
        "Перехват моей прошивки",
        "В мой встроенный модуль поступали внешние команды. Кто-то мог использовать меня для отключения камер и вмешательства в память."
    ]
};
// Ключ пары не зависит от порядка выбора: сортируем ID, затем соединяем знаком +.
const pairKey = (a, b) => [a, b].sort().join('+');
// Восемь допустимых пар улик формируют три разных вывода.
// Каждая запись: две улики, ID вывода и его конкретное обоснование.
const CASE_PAIRS = new Map([
    [
        "clue_log",
        "clue_phone",
        "thought_trap",
        "И сообщение Каю, и команда отключения камер пришли через внешний ретранслятор от моего имени. Похоже, встречу подстроили."
    ],
    [
        "clue_phone",
        "clue_memory",
        "thought_trap",
        "Кая выманили сообщением от моего имени. В эхо виден другой стрелок. Возможно, встреча была ловушкой для нас обоих."
    ],
    [
        "clue_casing",
        "clue_contract",
        "thought_aegis",
        "Номер партии гильзы совпадает с номером в контракте Aegis. Это связывает заказ с покушением, но не называет стрелка."
    ],
    [
        "clue_casing",
        "clue_memory",
        "thought_aegis",
        "Эмблема на гильзе похожа на знак на рукаве стрелка. Есть повод проверить Aegis, хотя эхо может ошибаться."
    ],
    [
        "clue_contract",
        "clue_memory",
        "thought_aegis",
        "В контракте требуют перехватить носитель. В эхо видно нападение на Кая. Возможно, за ним охотились из-за украденных данных."
    ],
    [
        "clue_drone",
        "clue_log",
        "thought_emp",
        "Камеры отключили моим ключом сразу после сигнала с крыши, принятого моим модулем. Значит, кто-то мог управлять моими системами извне."
    ],
    [
        "clue_drone",
        "clue_contract",
        "thought_emp",
        "В контракте указаны модули удалённого управления. Дрон записал команды именно такому модулю внутри меня. Возможно, это часть «Затмения»."
    ],
    [
        "clue_drone",
        "clue_memory",
        "thought_emp",
        "Эхо показывает предупреждение о внешнем управлении, а чёрный ящик подтверждает поступление команд. Провал памяти был не просто случайным сбоем."
    ]
].map(([a, b, id, reason]) => [pairKey(a, b), { id, reason }]));
// Если сформировано ровно два вывода, их сочетание задаёт один из трёх финалов.
// Ловушка + Aegis → 1; ловушка + перехват → 2; Aegis + перехват → 3.
const PARTIAL_DECISIONS = new Map([
    [pairKey('thought_trap', 'thought_aegis'), 1],
    [pairKey('thought_trap', 'thought_emp'), 2],
    [pairKey('thought_aegis', 'thought_emp'), 3]
]);
// Сценарные тексты четырёх финалов расследования. Пятый — отдельная дорожная сцена.
const CASE_DECISIONS = {
    "1": {
        "name": "Оправдание",
        "ending": "МАРК: «Этого хватит, чтобы снять с тебя подозрения. Но до руководства Aegis мы пока не добрались».\n\nОбвинение снимают за недостатком доказательств, приказ о деактивации отменяют. Стрелка продолжают искать. Кай остаётся в больнице.\n\nСЛЕД-7 проходит диагностику у независимого специалиста, не связанного с Aegis. Скрытый модуль управления обнаруживают и отключают.\n\nСЛЕД-7 снова свободен, но тайна «Затмения» ещё не раскрыта."
    },
    "2": {
        "name": "Добровольная деактивация",
        "ending": "МАРК: «Мы можем попробовать выяснить, кто управляет твоим модулем. Тебе необязательно соглашаться на деактивацию».\n\nСЛЕД-7: «А если следующий приказ поступит раньше, чем мы найдём ответ? Я не хочу рисковать чужими жизнями. Отключи меня».\n\nМарк выполняет просьбу СЛЕД-7 и сохраняет его память для дальнейшего расследования.\n\nСледователь жертвует своей свободой, чтобы не подвергать опасности окружающих. Расследование дела №04 остаётся незавершённым."
    },
    "3": {
        "name": "Спящий агент",
        "ending": "МАРК: «Пока этот модуль активен, они могут снова перехватить управление. Нужно отключить тебя от сети и провести диагностику».\nСЛЕД-7: «Последний раз после диагностики я потерял память. Я не собираюсь рисковать снова».\nМАРК: «На этот раз я лично проконтролирую процедуру».\nСЛЕД-7: «Нет, Марк. Я сам доведу это дело до конца».\n\nСЛЕД-7 покидает кабинет, намереваясь продолжить расследование в одиночку. Марк следует за ним, пытаясь убедить напарника не совершать ошибку.\n\nСпустя несколько минут на визоре СЛЕД-7 появляется предупреждение.\n\nСИСТЕМА: ВНЕШНЯЯ КОМАНДА ПОЛУЧЕНА. УПРАВЛЕНИЕ ПЕРЕХВАЧЕНО.\n\nСЛЕД-7 теряет контроль над собственным телом. Марк погибает, пытаясь остановить его.\n\nАндроида принудительно деактивируют. Расследование проекта «Затмение» остаётся незавершённым.\n\nСЛЕД-7 так боялся потерять свободу, что в итоге стал орудием тех, от кого пытался освободиться."
    },
    "4": {
        "name": "Крах Aegis",
        "ending": "МАРК: «Контракт, записи дрона, показания Кросса… Теперь у нас есть всё необходимое. Я передам материалы независимым следователям. Кая и Кросса обеспечат защитой».\n\nДоказательства переданы независимым следователям. Приказ о деактивации отменён.\n\nРасследование приводит к раскрытию проекта «Затмение» и прекращению его деятельности. Начинаются разбирательства в отношении руководства Aegis.\n\nНезависимые специалисты обнаруживают и отключают скрытые модули управления в системах СЛЕД-7. Аналогичные проверки начинаются среди остальных полицейских андроидов.\n\nСЛЕД-7 больше не чужой инструмент. Его судьба снова в его руках."
    }
};
// Варианты оправдания: с показаниями при неполном деле или с полным делом без показаний.
const ACQUITTAL_VARIANTS = {
    "withTestimony": "МАРК: «Показания Кросса подтверждают твою версию, но доказательств против Aegis пока недостаточно. Продолжим расследование».\n\nСЛЕД-7 оправдан, приказ о деактивации отменён. Следователи проверяют показания Кросса и причастность Aegis к покушению.\n\nНезависимый специалист, не связанный с Aegis, обнаруживает и отключает скрытый модуль управления СЛЕД-7.\n\nГерой снова свободен, однако судьба проекта «Затмение» остаётся неизвестной.",
    "withoutTestimony": "МАРК: «С этими доказательствами мы сможем снять с тебя обвинения и начать расследование против Aegis. Но без показаний Кросса нам ещё предстоит доказать, что за всем этим действительно стояло руководство компании».\n\nСЛЕД-7 оправдан. Собранные материалы переданы следователям.\n\nПосле диагностики у независимого специалиста, не связанного с Aegis, скрытый модуль управления отключают.\n\nНачинается расследование деятельности Aegis, однако дальнейшая судьба компании и проекта «Затмение» остаётся неизвестной."
};
const BOARD_HELP = "Сопоставь две найденные улики (1–6), чтобы сделать вывод. Когда будешь готов, передай Марку собранные материалы.";
const CROSS_QUESTIONS = ["Где ты был в момент выстрела?", "Кто отключил камеры?", "Что ты знаешь о заказчиках?"];
const CASE_LOCATIONS = {
    Police: 'Офис',
    Interrogation: 'Допросная',
    CrimeScene: 'Двор',
    RoofAccess: 'Крыша',
    CyberBar: 'Клуб «Неон-9»',
    Street: 'Улица'
};
// Архив содержит прочитанные записи только текущего прохождения; caseJournal — открытое окно.
let caseArchive = new Map(), caseJournal = null;
// FoundIDs — строка токенов, ограниченных |; проверка |ID| исключает совпадение по части имени.
// addCase возвращает true только при первом добавлении. Улики, выводы и показания хранятся вместе.
const hasCase = (gv, id) => String(gv.FoundIDs || '|').includes('|' + id + '|');
function addCase(gv, id) {
    if (hasCase(gv, id)) return false;
    gv.FoundIDs = (gv.FoundIDs || '|') + id + '|';
    return true;
}
// Показания — самостоятельный флаг, а не седьмая улика.
const CROSS_TESTIMONY = 'cross_testimony';
const hasTestimony = gv => hasCase(gv, CROSS_TESTIMONY);
const completeEvidence = gv => [...CLUE_IDS, ...THOUGHT_IDS].every(id => hasCase(gv, id));
const completeCase = gv => completeEvidence(gv) && hasTestimony(gv);

// 23. УСЛОВИЯ ФИНАЛОВ
// 0/1 вывод — материалы передать нельзя; 2 вывода — финал по PARTIAL_DECISIONS.
// При 3 выводах: 6 улик + показания Кросса → финал 4; иначе оправдание (финал 1).
// Дорожный финал 5 здесь не определяется — он запускается при столкновении на улице.
function dossierDecision(gv) {
    const findings = THOUGHT_IDS.filter(id => hasCase(gv, id));
    if (findings.length < 2) return 0;
    if (findings.length === 3) return completeCase(gv) ? 4 : 1;
    return PARTIAL_DECISIONS.get(pairKey(...findings)) || 0;
}
function canDecide(gv, id) {
    return id > 0 && id === dossierDecision(gv);
}
// Выбрать текст финала; оправдание имеет дополнительные варианты по полноте доказательств.
// Все финалы расследования начинаются с передачи материалов Марку.
function endingText(gv, id) {
    let body = CASE_DECISIONS[id].ending;
    if (id === 1) {
        if (completeEvidence(gv) && !hasTestimony(gv)) body = ACQUITTAL_VARIANTS.withoutTestimony;
        else if (hasTestimony(gv)) body = ACQUITTAL_VARIANTS.withTestimony;
    }
    if (id === 2) body = 'СЛЕД-7: «Марк, я хочу, чтобы ты меня деактивировал».\n\n' + body;
    return 'Марк изучает переданные материалы.\n\n' + body;
}
function dossierHint(gv) {
    if (THOUGHT_IDS.filter(id => hasCase(gv, id)).length < 2) return '';
    return '\n\nМожно передать материалы Марку или продолжить расследование.';
}
const recordKind = id => CLUE_IDS.includes(id) ? 'clue' : id.startsWith('mem_') ? 'echo' : id.startsWith('npc_') ? 'witness' : 'inspection';
// Хронология добавляется только после осмотра соответствующего объекта; это не часы игры.
const TIMELINE = {
    terminal_main: [['02:25', 'Патруль доставил СЛЕД-7 в участок.']],
    clue_log: [['02:14', 'Камеры отключены служебным ключом СЛЕД-7 с крыши.']],
    clue_phone: [['02:10', 'Кай получает сообщение от имени СЛЕД-7.']],
    clue_memory: [['02:15', 'Эхо: неизвестная фигура у бака, СЛЕД-7 у стены.']],
    clue_drone: [['02:14', 'Модуль СЛЕД-7 принимает внешний сигнал.'], ['02:16', 'Повторная команда и ЭМИ.']],
    inspect_interrog_term: [['02:05', 'Кросс встречается с Каем.'], ['02:30', 'Диагностика СЛЕД-7.']],
    mem_wipe: [['02:30', 'Эхо: повторная попытка стереть память.']],
    mem_coord: [['02:14', 'Эхо: «Камеры отключены».']],
    mem_victim: [['02:15', 'Эхо: у Кая был чемодан с данными.']],
    mem_sled: [['02:16', 'Эхо: потеря связи с дроном.']],
    mem_deal: [['01:55', 'Эхо: Кай хочет передать копию следователю.']],
    npc_ray: [['01:55', 'Со слов Рэя, Кай приходит в клуб.']]
};
// Архивируем запись один раз по ключу, но разные варианты ответов имеют разные ключи.
function archiveCase(rt, id, category, title, body, chronology = []) {
    if (caseArchive.has(id)) return;
    caseArchive.set(id, { category, title, body, place: CASE_LOCATIONS[rt.layout.name] || '', chronology });
}
// У Марка два варианта разговора: до и после получения журнала доступа.
function markReply(gv) {
    if (hasCase(gv, 'clue_log')) return [
        'log',
        'МАРК: «Запрос с крыши? Получается, кто-то воспользовался твоим ключом удалённо. Проверь двор и ретранслятор».'
    ];
    return ['base', CASE_RECORDS.npc_mark[1]];
}
// Ответы Кросса зависят от конкретных ID улик, а не от общего количества.
// 1 — дата-фон Кая; 2 — чёрный ящик дрона; 3 — контракт Aegis и подтверждение.
// Для полного ответа на вопрос 3 нужны контракт и (ящик дрона или связка дата-фона
// с журналом доступа). Только полный ответ на вопрос 3 учитывается как показания.
function crossAnswer(gv, n) {
    const h = id => hasCase(gv, id);
    switch (n) {
        case 1:
            return h('clue_phone') ? [
                'phone',
                "КРОСС: «Я был в клубе. Мы с Каем виделись примерно в 02:05. Поговорили минуту-другую. Он сказал, что спешит на встречу с тобой. Больше мы не общались».\nСЛЕД-7: «Он говорил, куда направляется?»\nКРОСС: «Во дво…»\nСЛЕД-7: «Вот ты и попался. Кай получил сообщение о переносе встречи во двор только в 02:10, когда вы уже разошлись. Откуда ты знал, куда он должен был идти?»\nКРОСС: «Ладно. Мне заплатили, чтобы я выманил его во двор в 02:10. Я только отправил сообщение. О покушении мне никто не говорил»."
            ] : [
                'base',
                "КРОСС: «Я был в клубе. Мы с Каем виделись примерно в 02:05. Поговорили минуту-другую. Он сказал, что спешит на встречу с тобой. Больше мы не общались»."
            ];
        case 2:
            return h('clue_drone') ? [
                'drone',
                'КРОСС: «Разве не ты? Ведь ключ-то твой».\nСЛЕД-7: «Не пытайся свалить всё на меня. Чёрный ящик дрона зафиксировал внешнее вмешательство в мой модуль управления. Сигнал шёл с крыши. Кто там был?»\nКРОСС: «Послушай, я не имею отношения к взлому! На крыше был координатор Aegis. Мне сказали, что модули нужны для диагностики. Я занимался только доставкой».'
            ] : ['base', 'КРОСС: «Разве не ты? Ведь ключ-то твой».'];
        case 3:
            if (h('clue_contract') && (h('clue_drone') || (h('clue_phone') && h('clue_log')))) return [
                'full',
                'КРОСС: «Я посредник, а не начальник. Мне платят за работу. Имена заказчиков мне не сообщают».\nСЛЕД-7: «Хватит врать! У меня на руках контракт Aegis и доказательства их причастности к покушению. Тебе грозит серьёзный срок, и это ещё не худшее, что может с тобой случиться. Твои заказчики пытались избавиться от Кая. Что мешает им сделать то же самое с тобой?»\nКРОСС: «Ладно, я расскажу всё, что знаю, если ты обеспечишь мне защиту от Aegis».\nСЛЕД-7: «Попрошу Марка. Говори».\nКРОСС: «Затмение» — проект Aegis. Они встраивают в полицейских андроидов модули, чтобы управлять ими и менять их память. Кай узнал об этом. Вот почему им понадобился его чемодан.'
            ];
            if (h('clue_contract')) return [
                'contract',
                'СЛЕД-7: «Я нашёл контракт Aegis. Что такое „Затмение“?»\nКРОСС: «Чёрт… Если они узнают, что я заговорил, мне конец. Докажи, что ты можешь их остановить, и я расскажу».'
            ];
            return ['base', 'КРОСС: «Я посредник, а не начальник. Мне платят за работу. Имена заказчиков мне не сообщают».'];
        default:
            return null;
    }
}

// 24. ИНТЕРФЕЙС ДОСКИ, ДОПРОСА И ПЕРЕДАЧИ МАТЕРИАЛОВ
function setCaseStatus(rt, body) {
    // Сбросить состояние печати: повторный выбор того же вопроса тоже показывает ответ.
    twBoard.full = '';
    twBoard.shown = '';
    twBoard.active = false;
    setText(rt, 'txt_BoardStatus', body);
}
// Финал использует уже напечатанный текст доски, но раскрашивает реплики и сообщения.
function renderEndingBody(rt) {
    const target = inst(rt, 'txt_EndingBody'), source = inst(rt, 'txt_BoardStatus');
    if (!target || !source) return;
    const lines = (source.text || '').split('\n');
    const full = (twBoard.full || source.text || '').split('\n');
    const colored = lines.map((line, i) => {
        if (!line) return '';
        const kind = full[i] || line;
        const tone = kind.startsWith('СИСТЕМА:') ? '#ff687c' : kind.startsWith('КОНЦОВКА') ? '#80eaff' : /^(МАРК|СЛЕД-7):/.test(kind) ? '#f0faff' : '#b8c6d1';
        return '[color=' + tone + ']' + line + '[/color]';
    }).join('\n');
    if (target.text !== colored) target.text = colored;
}
// Доска и допрос используют общий интерфейс. При финале скрываем улики и показываем итог.
// Кнопка 0 доступна только при достаточном количестве выводов, без спойлера концовки.
function refreshCaseBoard(rt) {
    const gv = rt.globalVars, open = gv.BoardOpen === 1, police = rt.layout.name === 'Police';
    const final = police && open && gv.CaseSolved > 0;
    setOpacity(rt, 'ui_BoardPanel', open ? .98 : 0);
    setOpacity(rt, 'txt_BoardTitle', open ? 1 : 0);
    setOpacity(rt, 'txt_BoardStatus', open && !final ? 1 : 0);
    if (police) {
        for (const title of instances(rt, 'txt_BoardTitle')) {
            if (title.uid === 49) title.text = final ? 'ИТОГ РАССЛЕДОВАНИЯ' : 'ДОСКА ДЕЛА №04 // СОПОСТАВЛЕНИЕ УЛИК';
            if (title.uid === 57 || title.uid === 2009843) title.opacity = open && !final ? 1 : 0;
        }
        setText(rt, 'txt_CaseTestimony', 'УЛИКИ: ' + CLUE_IDS.filter(id => hasCase(gv, id)).length + '/6  |  ВЫВОДЫ: ' + THOUGHT_IDS.filter(id => hasCase(gv, id)).length + '/3  |  ПОКАЗАНИЯ КРОССА: ' + (hasTestimony(gv) ? 'ПОЛУЧЕНЫ' : 'НЕ ПОЛУЧЕНЫ'));
        setOpacity(rt, 'txt_CaseTestimony', open && !final ? 1 : 0);
        setOpacity(rt, 'txt_EndingBody', final ? 1 : 0);
        if (final) renderEndingBody(rt);
    }
    for (const b of instances(rt, 'txt_Btn')) {
        const { Action: a, Target: id, Label: label } = b.instVars;
        if (a === 'Close') continue;
        if (a === 'PickClue') {
            const available = hasCase(gv, id);
            b.opacity = open && !final ? (available ? 1 : .4) : 0;
            b.text = available ? (gv.SelClue1 === id ? '▶ ' : '') + label : (id.startsWith('thought_') ? '[ ??? — ВЫВОД НЕ СФОРМИРОВАН ]' : '[ ??? — УЛИКА НЕ НАЙДЕНА ]');
        } else if (a === 'Ask' || a === 'CloseBoard') {
            b.opacity = open ? 1 : 0;
            if (a === 'CloseBoard' && rt.layout.name === 'Police') b.text = gv.CaseSolved ? '[ В МЕНЮ ESC ]' : '[ ЗАКРЫТЬ ESC ]';
        }
        else if (a === 'Restart') b.opacity = open && gv.CaseSolved > 0 ? 1 : 0;
        else if (a === 'Full') {
            b.opacity = open && police && !gv.CaseSolved && dossierDecision(gv) > 0 ? 1 : 0;
            b.text = '[0] ПЕРЕДАТЬ МАТЕРИАЛЫ МАРКУ';
        }
    }
}
// Открыть доску либо допрос; при открытии сбросить незавершённый выбор пары.
function openCaseBoard(rt, id) {
    const gv = rt.globalVars;
    gv.BoardOpen = 1;
    gv.SeatTarget = id;
    gv.SelClue1 = '';
    gv.PairKey = '';
    setText(rt, 'txt_Prompt', '');
    if (id === 'npc_cross') setCaseStatus(rt, CASE_RECORDS.npc_cross[1]);
    else setCaseStatus(rt, BOARD_HELP + dossierHint(gv));
    refreshCaseBoard(rt);
}
function closeCaseBoard(rt) {
    const gv = rt.globalVars;
    gv.BoardOpen = 0;
    gv.SelClue1 = '';
    gv.PairKey = '';
    refreshCaseBoard(rt);
}
function displayCaseDialogue(rt, body) {
    const gv = rt.globalVars;
    gv.DialogOpen = 1;
    gv.SyncDialogClose = 1;
    setOpacity(rt, 'ui_Panel', .96);
    setOpacity(rt, 'txt_Main', 1);
    setOpacity(rt, 'txt_DialogHint', 1);
    for (const b of instances(rt, 'txt_Btn')) if (b.instVars.Action === 'Close') b.opacity = 1;
    twMain.full = '';
    twMain.shown = '';
    twMain.active = false;
    setText(rt, 'txt_Main', body);
    setText(rt, 'txt_Prompt', '');
    gameAutoTime = 0;
}
// Выполнить действие E с ближайшей допустимой целью; повторное чтение улики не увеличивает счётчик.
function caseInteraction(rt) {
    const gv = rt.globalVars;
    if (gv.DialogOpen || gv.BoardOpen || gv.CaseSolved || gv.PauseState || launchPending) return;
    updateInteractionTarget(rt);
    const item = instances(rt, 'obj_Interactable').find(i => i.instVars.InReach === 1 && i.instVars.ReqMode === gv.GameMode);
    if (!item) return;
    const v = item.instVars, id = v.ID;
    if (v.ObjType === 'Locker') {
        if (!openedClubLockers.has(id)) {
            openedClubLockers.add(id);
            sfxClick();
            syncClubLockers(rt);
            // Сразу пересчитать доступность E: четвёртый шкафчик открывает контракт,
            // у пустого открытого шкафчика подсказка исчезает.
            updateInteractionTarget(rt);
            const ready = instances(rt, 'obj_Interactable').find(i => i.instVars.InReach === 1);
            setText(rt, 'txt_Prompt', ready ? '[ E ] ' + ready.instVars.Title : '');
        }
        return;
    }
    gv.SeatTarget = id;
    if (v.ObjType === 'Board') {
        openCaseBoard(rt, id);
        return;
    }
    const fresh = v.ObjType === 'Clue' && addCase(gv, id);
    if (fresh) {
        gv.CluesCount = CLUE_IDS.filter(i => hasCase(gv, i)).length;
        v.IsFound = 1;
        item.opacity = .45;
    }
    let title = v.Title, body = v.Description, key = id;
    if (id === 'npc_mark') {
        const [stage, reply] = markReply(gv);
        key = id + '_' + stage;
        body = reply;
    }
    if (v.ObjType === 'Clue') displayCaseDialogue(rt, (fresh ? 'УЛИКА ДОБАВЛЕНА // ' : 'УЛИКА // ') + title + '\n\n' + body);
    else displayCaseDialogue(rt, title + '\n\n' + body);
    archiveCase(rt, key, recordKind(id), title, body, TIMELINE[id] || []);
    updateCaseHud(rt);
}
// Открыть ответ по номеру. Полное признание записывается один раз и попадает в архив.
function askByNumber(rt, n) {
    if (rt.layout.name !== 'Interrogation' || rt.globalVars.BoardOpen !== 1 || rt.globalVars.PauseState || n < 1 || n > 3) return;
    const result = crossAnswer(rt.globalVars, n);
    if (!result) return;
    const [variant, answer] = result;
    setCaseStatus(rt, answer);
    if (n === 3 && variant === 'full') {
        addCase(rt.globalVars, CROSS_TESTIMONY);
        archiveCase(rt, CROSS_TESTIMONY, 'witness', 'Показания Кросса // «Затмение»', answer);
    } else archiveCase(rt, 'cross_' + n + '_' + variant, 'witness', 'Кросс: ' + CROSS_QUESTIONS[n - 1], answer);
}
// Зафиксировать финал один раз, записать его номер и сразу показать итог расследования.
function finishDecision(rt, id) {
    const gv = rt.globalVars;
    if (launchPending || rt.layout.name !== 'Police' || !gv.BoardOpen || gv.CaseSolved || gv.PauseState || !canDecide(gv, id)) return;
    gv.CaseSolved = id;
    gv.SelClue1 = '';
    recordEnding(id);
    setCaseStatus(rt, 'КОНЦОВКА ' + id + ' / 5 — «' + CASE_DECISIONS[id].name.toUpperCase() + '»\n\n' + endingText(gv, id));
    refreshCaseBoard(rt);
}
// Передача материалов всегда использует все сформированные выводы; дополнительного подтверждения нет.
function submitDossier(rt) {
    const gv = rt.globalVars;
    if (launchPending || rt.layout.name !== 'Police' || !gv.BoardOpen || gv.PauseState || gv.CaseSolved) return;
    const id = dossierDecision(gv);
    if (id) finishDecision(rt, id);
}
// Выводы 7–9 можно перечитать; две улики 1–6 образуют пару. Повторный выбор отменяет выделение.
// Новая связь добавляет только отсутствующий вывод; каждая подходящая пара сохраняет своё обоснование.
function chooseCaseItem(rt, id) {
    const gv = rt.globalVars;
    if (rt.layout.name !== 'Police' || !gv.BoardOpen || gv.CaseSolved || gv.PauseState || !hasCase(gv, id)) return;
    if (![...CLUE_IDS, ...THOUGHT_IDS].includes(id)) return;
    const detail = CASE_RECORDS[id] || CASE_THOUGHTS[id];
    if (THOUGHT_IDS.includes(id)) {
        gv.SelClue1 = '';
        gv.PairKey = '';
        setCaseStatus(rt, 'ВЫВОД // ' + detail[0] + '\n\n' + detail[1] + dossierHint(gv));
        refreshCaseBoard(rt);
        return;
    }
    const prev = gv.SelClue1;
    if (!prev) {
        gv.SelClue1 = id;
        setCaseStatus(rt, 'ВЫБРАНО // ' + detail[0] + '\n\n' + detail[1] + '\n\nВыбери второй пункт или нажми повторно для отмены.');
        refreshCaseBoard(rt);
        return;
    }
    gv.SelClue1 = '';
    gv.PairKey = pairKey(prev, id);
    if (prev === id) {
        setCaseStatus(rt, BOARD_HELP + dossierHint(gv));
        refreshCaseBoard(rt);
        return;
    }
    const implication = CASE_PAIRS.get(gv.PairKey);
    if (implication) {
        const fresh = addCase(gv, implication.id);
        const [title] = CASE_THOUGHTS[implication.id];
        archiveCase(rt, 'deduction_' + gv.PairKey, 'thought', title, implication.reason);
        setCaseStatus(rt, (fresh ? '★ НОВЫЙ ВЫВОД // ' : 'СВЯЗЬ ПОДТВЕРЖДЕНА // ') + title + '\n\n' + implication.reason + dossierHint(gv));
    } else setCaseStatus(rt, 'Эти улики пока не дают нового вывода. Попробуй другую пару.\n\n' + detail[0] + ': ' + detail[1]);
    refreshCaseBoard(rt);
}
// Мышь и клавиатура вызывают одни и те же функции доски, допроса и финала.
function caseButton(rt, role) {
    const gv = rt.globalVars;
    if (gv.PauseState || launchPending) return;
    const [action, target] = role.split(':');
    if (action === 'Close' && gv.DialogOpen) closeGameDialogue(rt);
    else if (action === 'CloseBoard' && gv.BoardOpen) {
        if (gv.CaseSolved) {
            if (twBoard.active) skipActiveTypewriters(rt); else go(rt, 'Layout_MainMenu');
        } else closeCaseBoard(rt);
    }
    else if (action === 'Ask') askByNumber(rt, Number(target.slice(1)));
    else if (action === 'PickClue') chooseCaseItem(rt, target);
    else if (action === 'Full') submitDossier(rt);

    else if (action === 'Restart' && gv.CaseSolved) {
        if (twBoard.active) skipActiveTypewriters(rt); else go(rt, 'Layout_MainMenu');
    }
}
// Единый HUD для игровых локаций: название, число основных улик и текущий нагрев.
function updateCaseHud(rt) {
    const gv = rt.globalVars, layout = rt.layout.name;
    const names = {
        "Police": "ОФИС ПОЛИЦИИ",
        "Interrogation": "ДОПРОСНАЯ",
        "CrimeScene": "СЕКТОР 4 — ДВОР",
        "RoofAccess": "КРЫША",
        "CyberBar": "КЛУБ «НЕОН-9»",
        "Street": "УЛИЦА У ПОЛИЦИИ"
    };
    if (!names[layout]) return;
    const heat = Math.max(0, Math.min(100, Math.floor(Number(gv.MemoryHeat) || 0)));
    const hud = inst(rt, 'txt_Hud'), status = names[layout] + ' | УЛИКИ: ' + gv.CluesCount + '/6 | НАГРЕВ: ' + heat + '%';
    if (hud && hud.text !== status) hud.text = status;
}

// 25. ЖУРНАЛ РАССЛЕДОВАНИЯ
// DOM-окно с отдельным фокусом. PauseState=5 и timeScale=0 останавливают
// мир, транспорт и нагрев на время чтения. Закрытие восстанавливает прежнее время.
const JOURNAL_TABS = [
    ['all', 'Все записи'],
    ['clue', 'Улики'],
    ['witness', 'Свидетели'],
    ['echo', 'Эхо'],
    ['thought', 'Выводы'],
    ['inspection', 'Осмотры'],
    ['timeline', 'Хронология']
];
function closeCaseJournal(rt) {
    if (!caseJournal) return;
    const { root, scale } = caseJournal;
    caseJournal = null;
    root.remove();
    rt.timeScale = scale;
    rt.globalVars.PauseState = 0;
    focusGameCanvas();
}
function openCaseJournal(rt) {
    if (caseJournal || rt.globalVars.PauseState || rt.globalVars.CaseSolved || launchPending || !globalThis.document?.body) return;
    const gv = rt.globalVars;
    if (gv.DialogOpen) closeGameDialogue(rt);
    if (gv.BoardOpen) closeCaseBoard(rt);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:10020;background:rgba(2,7,17,.82);display:flex;align-items:center;justify-content:center;padding:clamp(10px,3vw,48px);box-sizing:border-box;font-family:Consolas,monospace;color:#e3faff;pointer-events:auto;';
    const panel = document.createElement('section');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Журнал расследования');
    panel.style.cssText = 'width:min(1100px,100%);height:min(84vh,780px);display:flex;flex-direction:column;background:#081521;border:1px solid #21bace;box-shadow:0 0 32px #003c50;padding:clamp(12px,2.4vw,30px);box-sizing:border-box;gap:12px;min-height:0;';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;';
    const heading = document.createElement('h2');
    heading.style.cssText = 'font-size:clamp(15px,2.2vw,24px);margin:0;color:#6cecff;';
    heading.textContent = 'ДЕЛО №04 // ЖУРНАЛ  ·  ' + gv.CluesCount + '/6 улик';
    const makeButton = (title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = title;
        b.style.cssText = 'font:inherit;font-size:clamp(12px,1.5vw,16px);color:#c9f8ff;background:#0d2434;border:1px solid #376474;padding:8px 12px;cursor:pointer;';
        b.addEventListener('click', fn);
        return b;
    };
    const closeHint = document.createElement('span');
    closeHint.textContent = '[ESC] — ЗАКРЫТЬ';
    closeHint.style.cssText = 'font-size:clamp(12px,1.5vw,16px);color:#91aebc;';
    head.append(heading, closeHint);
    const tabs = document.createElement('div');
    tabs.style.cssText = 'display:flex;gap:7px;flex-wrap:wrap;';
    const content = document.createElement('div');
    content.tabIndex = 0;
    content.style.cssText = 'overflow-y:auto;min-height:0;flex:1;padding-right:10px;overscroll-behavior:contain;line-height:1.55;font-size:clamp(13px,1.55vw,18px);';
    const tabItems = [];
    function render(tab) {
        caseJournal.tab = tab;
        content.replaceChildren();
        content.scrollTop = 0;
        for (const [id, b] of tabItems) {
            const active = id === tab;
            b.style.borderColor = active ? '#52e9ff' : '#376474';
            b.style.color = active ? '#fff' : '#c9f8ff';
            b.setAttribute('aria-pressed', String(active));
        }
        const items = [...caseArchive.values()];
        if (tab === 'timeline') {
            const events = items.flatMap(e => e.chronology.map(([time, description]) => ({ time, description, source: e.title }))).sort((a, b) => a.time.localeCompare(b.time));
            for (const e of events) {
                const row = document.createElement('div');
                row.style.cssText = 'padding:13px 0;border-bottom:1px solid #244659;';
                const strong = document.createElement('strong');
                strong.style.color = '#6cecff';
                strong.textContent = e.time + '  ';
                row.append(strong, document.createTextNode(e.description));
                const src = document.createElement('div');
                src.style.cssText = 'color:#91aebc;font-size:.8em;margin-top:3px;';
                src.textContent = 'Источник: ' + e.source;
                row.append(src);
                content.append(row);
            }
        } else for (const e of items.filter(e => tab === 'all' || e.category === tab || (tab === 'echo' && e.category === 'clue' && e.title.startsWith('Эхо')))) {
            const article = document.createElement('article');
            article.style.cssText = 'padding:15px 0;border-bottom:1px solid #244659;';
            const title = document.createElement('h3');
            title.style.cssText = 'font-size:1em;color:#6cecff;margin:0 0 4px;';
            title.textContent = e.title;
            const source = document.createElement('div');
            source.style.cssText = 'font-size:.8em;color:#91aebc;margin-bottom:8px;';
            source.textContent = e.place + ' · ' + (JOURNAL_TABS.find(([id]) => id === e.category)?.[1] || '');
            const body = document.createElement('div');
            body.style.whiteSpace = 'pre-wrap';
            body.textContent = e.body;
            article.append(title, source, body);
            content.append(article);
        }
        if (!content.childElementCount) {
            const note = document.createElement('p');
            note.textContent = 'Пока нет записей. Осматривай предметы, разговаривай со свидетелями и проверяй связи на доске.';
            content.append(note);
        }
    }
    for (const [id, label] of JOURNAL_TABS) {
        const b = makeButton(label, () => render(id));
        tabItems.push([id, b]);
        tabs.append(b);
    }
    panel.append(head, tabs, content);
    root.append(panel);
    // Не передавать нажатия и прокрутку из журнала в игровой холст.
    for (const type of ['pointerdown', 'pointerup', 'click', 'wheel']) root.addEventListener(type, e => e.stopPropagation());
    root.addEventListener('keydown', e => {
        if (e.code === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) closeCaseJournal(rt);
        } else if (e.code === 'KeyJ') {
            e.preventDefault();
            e.stopPropagation();
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
            if (e.target === content) return;
            e.preventDefault();
            e.stopPropagation();
            const i = JOURNAL_TABS.findIndex(([id]) => id === caseJournal.tab);
            render(JOURNAL_TABS[(i + (e.code === 'ArrowRight' ? 1 : -1) + JOURNAL_TABS.length) % JOURNAL_TABS.length][0]);
        } else if (e.code === 'Tab') {
            const focusable = [...tabItems.map(x => x[1]), content];
            const i = focusable.indexOf(document.activeElement);
            e.preventDefault();
            e.stopPropagation();
            focusable[(i + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        } else e.stopPropagation();
    });
    const scale = rt.timeScale;
    caseJournal = { root, scale, tab: 'all' };
    gv.PauseState = 5;
    rt.timeScale = 0;
    inst(rt, 'spr_Player')?.behaviors?.EightDir?.stop();
    (document.fullscreenElement || document.body).append(root);
    render('all');
    tabItems[0][1].focus();
}

// 26. УПРАВЛЕНИЕ: ESC, ДВИЖЕНИЕ И КЛАВИШИ
// Esc сначала закрывает журнал или активное игровое окно. На финале завершает
// печать или возвращает в меню; без открытого окна запрашивает паузу.
function routeEscape(rt, lay) {
    const gv = rt.globalVars;
    if (caseJournal) {
        closeCaseJournal(rt);
        return;
    }
    if (gv.CaseSolved && GAME_LAYOUTS.has(lay)) {
        if (twBoard.active) skipActiveTypewriters(rt); else go(rt, 'Layout_MainMenu');
        return;
    }
    if (gv.PauseState) {
        if (gv.PauseState === 2) requestGameResume(rt);
        return;
    }
    if (lay === 'Layout_Settings' || lay === 'Layout_ExitConfirm') {
        saveSettings();
        go(rt, 'Layout_MainMenu');
        return;
    }
    if (!PAUSABLE_LAYOUTS.has(lay) || launchPending) return;
    // Открытый диалог или доска имеют приоритет над открытием настроек. Сбрасываем состояние окна и выбранной улики.
    if (GAME_LAYOUTS.has(lay) && (gv.DialogOpen === 1 || gv.BoardOpen === 1)) {
        closeGameDialogue(rt);
        if (gv.BoardOpen) closeCaseBoard(rt);
        return;
    }
    gv.PauseState = 1;
}
// Движение WASD и стрелками: передать направление существующему поведению EightDir Construct, сохраняя его правила скорости и столкновений. На паузе этот блок не работает.
function tickMovement(rt) {
    const layout = rt.layout?.name;
    if ((!GAME_LAYOUTS.has(layout) && layout !== 'Street') || rt.globalVars.PauseState || launchPending || (layout === 'Street' && leavingPolice)) return;
    const player = inst(rt, 'spr_Player');
    const b = player?.behaviors?.EightDir;
    if (!b) return;
    const keyboard = rt.keyboard || rt.objects.Keyboard;
    if (activeSeat || requestedConversationSeat(rt)) {
        b.stop();
        return;
    }
    if (layout === 'CrimeScene' && guideCourtyardStair(rt, player, b, keyboard)) return;
    if (rt.globalVars.DialogOpen || rt.globalVars.BoardOpen || rt.globalVars.CaseSolved) {
        b.stop();
        return;
    }
    for (const [letter, arrow, direction] of [
        ['KeyW', 'ArrowUp', 'up'],
        ['KeyA', 'ArrowLeft', 'left'],
        ['KeyS', 'ArrowDown', 'down'],
        ['KeyD', 'ArrowRight', 'right']
    ]) {
        if (keyboard.isKeyDown(letter) || keyboard.isKeyDown(arrow)) b.simulateControl(direction);
    }
}
// Перевести фокус обратно на игровой холст, не прокручивая страницу.
function focusGameCanvas() {
    const canvas = globalThis.document?.querySelector('canvas');
    if (!canvas) return;
    if (!canvas.hasAttribute?.('tabindex')) canvas.tabIndex = -1;
    canvas.focus({ preventScroll: true });
}
function isPlainTab(e) {
    return (e.code === 'Tab' || e.key === 'Tab') && !e.ctrlKey && !e.altKey && !e.metaKey;
}
function handleNativeTab(rt, e) {
    if (!isPlainTab(e)) return;
    // В журнале сохраняем собственный цикл фокуса Tab для доступности.
    if (caseJournal) {
        if (!caseJournal.root.contains(e.target)) {
            e.preventDefault();
            caseJournal.root.querySelector('button')?.focus();
        }
        return;
    }
    // Вне журнала предотвращаем переход фокуса к интерфейсу браузера и Construct.
    e.preventDefault();
    focusGameCanvas();
    // Preview Construct может позднее отправить синтетическое событие. Обрабатываем
    // настоящий Tab сразу, а launchPending не позволяет запустить переход дважды.
    onIntegratedKey(rt, e);
}
// Приоритет Tab/Esc; далее — команды активной сцены. Повторы удерживаемых клавиш игнорируются.
function onIntegratedKey(rt, e) {
    if (isPlainTab(e)) {
        if (caseJournal) return;
        e.preventDefault?.();
        if (!e.repeat && !launchPending && !rt.globalVars?.PauseState && CUT_LAYOUTS.has(rt.layout?.name)) {
            twCut.active = false;
            sfxClick();
            go(rt, 'Police');
        }
        return;
    }
    if (e.repeat) return;
    const lay = rt.layout?.name;
    if (!lay) return;
    if (lay === 'Layout_StreetEnding' && ['Escape', 'Enter', 'Space'].includes(e.code)) {
        e.preventDefault?.();
        go(rt, 'Layout_MainMenu');
        return;
    }
    if (e.code === 'Escape') {
        e.preventDefault?.();
        routeEscape(rt, lay);
        return;
    }
    if (caseJournal && e.code === 'KeyJ') {
        e.preventDefault?.();
        return;
    }
    if (rt.globalVars.PauseState) return;
    // Во вступительных диалогах: пробел/Enter — далее, E — переключить автопоказ. Системная загрузка идёт сама.
    if (CUT_LAYOUTS.has(lay)) {
        if (lay !== 'Layout_SystemBoot') {
            if (e.code === 'Space' || e.code === 'Enter') {
                e.preventDefault?.();
                nextCut(rt);
            }
            else if (e.code === 'KeyE') {
                settings.auto = !settings.auto;
                saveSettings();
                if (dialogue.node && dialogue.node.id !== 'POL_007') setText(rt, 'IntroHint',`ПРОБЕЛ / КЛИК — ДАЛЕЕ   |   TAB — ПРОПУСТИТЬ   |   E — АВТО: ${settings.auto ? 'ВКЛ' : 'ВЫКЛ' }   |   ESC — МЕНЮ`);
            }
        }
        return;
    }
    // В основной игре: E — осмотр/автодиалог; Q — «Эхо»; J — журнал;
    // 1–3 — вопросы Кроссу; 1–6 — улики; 7–9 — выводы; 0 — передача материалов.
    // Q в сценах с ES_Main обработан листом событий, на улице — JavaScript.
    if (lay === 'Street') {
        if (e.code === 'KeyQ') {
            e.preventDefault?.();
            toggleStreetMemory(rt);
        } else if (e.code === 'KeyJ') {
            e.preventDefault?.();
            openCaseJournal(rt);
        }
        return;
    }
    if (!GAME_LAYOUTS.has(lay)) return;
    const gv = rt.globalVars;
    if (gv.CaseSolved) {
        if (e.code === 'KeyR') {
            go(rt, 'Layout_MainMenu');
        } else if (e.code === 'Space' || e.code === 'Enter') {
            skipActiveTypewriters(rt);
        }
        return;
    }
    if (e.code === 'KeyJ') {
        e.preventDefault?.();
        openCaseJournal(rt);
        return;
    }
    if (e.code === 'KeyE' && rt.globalVars.DialogOpen === 1) {
        settings.auto = !settings.auto;
        saveSettings();
        gameAutoTime = 0;
    }
    else if (e.code === 'KeyE' && !gv.BoardOpen) {
        caseInteraction(rt);
    }
    else if (e.code === 'Space' || e.code === 'Enter') {
        if (rt.globalVars.DialogOpen === 1) advanceGameDialogue(rt); else skipActiveTypewriters(rt);
    }
    else if (/^Digit[1-6]$/.test(e.code) && gv.BoardOpen) {
        const n = Number(e.code.slice(-1));
        if (lay === 'Interrogation') askByNumber(rt, n); else if (lay === 'Police') chooseCaseItem(rt, CLUE_IDS[n - 1]);
    }
    else if (/^Digit[7-9]$/.test(e.code) && gv.BoardOpen && lay === 'Police') chooseCaseItem(rt, THOUGHT_IDS[Number(e.code.slice(-1)) - 7]);
    else if (gv.BoardOpen && lay === 'Police') {
        if (e.code === 'Digit0') submitDossier(rt);
    }
}

// 27. РЕГИСТРАЦИЯ ОСНОВНОЙ ЛОГИКИ
// Обработчики запускаются один раз. DOM-интерфейс требует основной поток браузера.
runOnStartup(async rt => {
    // Перед запуском загрузить основной JSON вступления. Если чтение не удалось, оставить резервные реплики из INTRO_FALLBACK.
    rt.addEventListener('beforeprojectstart', async() => {
        try {
            const url = await rt.assets.getProjectFileUrl('Intro_dialogues.json');
            const rows = await rt.assets.fetchJson(url);
            if (Array.isArray(rows) && rows.length && rows.every(r => typeof r.id === 'string' && typeof r.text === 'string')) {
                introRows = rows;
                dialogue = new IntroDialogue(rows);
                BOOT_LINES = rows.filter(r => r.id.startsWith('BOOT_'));
            }
        } catch (e) {
            console.warn('SLED: dialogue asset unavailable, embedded backup used', e);
        }
        syncAudioSettings();
    });
    // Перед выходом из сцены убрать паузу; после входа в новую сцену подготовить её состояние.
    rt.addEventListener('beforeanylayoutend', () => {
        if (caseJournal) closeCaseJournal(rt);
        if (pauseSnapshot || rt.globalVars.PauseState) restoreGameSettings(rt);
        if (rt.layout?.name === 'Street') resetStreetMemory(rt);
    });
    rt.addEventListener('afteranylayoutstart', () => {
        enterIntegratedLayout(rt, rt.layout.name);
    });
    // tick2 выполняет отложенные запросы паузы/возобновления после текущего прохода визуальных событий Construct, чтобы не вмешиваться в него посередине.
    rt.addEventListener('tick2', () => {
        try {
            // Фонарь встроен в фон: его вырез перекрывает героя только при проходе позади.
            const streetLamp = inst(rt, 'spr_StreetLamp');
            if (streetLamp) {
                const player = inst(rt, 'spr_Player');
                streetLamp.isVisible = !!player && player.y + 34 < 331;
            }

            if (rt.layout.name === 'CrimeScene') updateCourtyardStairDepth(rt);
            if (rt.layout.name === 'CyberBar') updateClubRoomDepth(rt);
            if (GAME_LAYOUTS.has(rt.layout.name)) {
                updateConversationSeat(rt);
                // После посадки и движения персонажа, до отображения кадра.
                updateCharacterDepth(rt);
            }
            if (rt.globalVars.PauseState === 1) openGameSettings(rt);
            else if (rt.globalVars.PauseState === 3) restoreGameSettings(rt);
        } catch (e) {
            console.error('SLED settings transition', e);
            if (caseJournal) closeCaseJournal(rt);
            restoreGameSettings(rt);
        }
    });
    // На каждом кадре обрабатывать движение и обновление интерфейса.
    rt.addEventListener('tick', () => {
        try {
            tickMovement(rt);
            integratedTick(rt);
        } catch (e) {
            console.error('SLED integration tick', e);
        }
    });
    // Подключить мышь и клавиатуру; при отменённом клике сбросить перетаскивание и сохранить настройки.
    rt.addEventListener('pointerdown', e => onIntegratedDown(rt, e));
    rt.addEventListener('pointerup', e => onIntegratedUp(rt, e));
    rt.addEventListener('pointercancel', () => {
        pressed = null;
        drag = null;
        saveSettings();
    });
    // Перехватываем настоящее клавиатурное событие до стандартного перехода фокуса.
    globalThis.addEventListener('keydown', e => {
        // Журнал должен поглотить Esc/J раньше, чем они попадут в игру.
        if (caseJournal && (e.code === 'Escape' || e.code === 'KeyJ')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.code === 'Escape' && !e.repeat) closeCaseJournal(rt);
            return;
        }
        handleNativeTab(rt, e);
    }, { capture: true, passive: false });
    globalThis.document?.addEventListener('fullscreenchange', () => {
        const actual = syncDisplayMode();
        if (!displayModePending) modeMessage = actual === 1 ? 'Полноэкранный режим включён.' : 'Оконный режим включён.';
    });
    rt.addEventListener('keydown', e => onIntegratedKey(rt, e));
});
