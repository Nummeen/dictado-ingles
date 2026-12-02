(() => {
  "use strict";

  const THEME_KEY = "dictado_theme";
  const VOICE_KEY = "dictado_voice";
  const DEFAULT_FILE_PATH = "./data/tatoeba_limpio.txt";
  const HARD_MAX_ITEMS = 200000;

  const NOVELTY_VOICES =
    /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;

  const DEFAULT_DECK = [
    { id: "def_1", text: "She drinks coffee every morning.", translation: "Ella toma café todas las mañanas." },
    { id: "def_2", text: "Where did you put my keys?", translation: "¿Dónde pusiste mis llaves?" },
    { id: "def_3", text: "I usually wake up at six o'clock.", translation: "Normalmente me despierto a las seis en punto." },
    { id: "def_4", text: "They don't work on weekends.", translation: "Ellos no trabajan los fines de semana." },
    { id: "def_5", text: "Can you speak a little slower, please?", translation: "¿Puedes hablar un poco más despacio, por favor?" },
    { id: "def_6", text: "We are going to the gym after work.", translation: "Vamos al gimnasio después del trabajo." },
    { id: "def_7", text: "He forgot to send the email yesterday.", translation: "Él olvidó enviar el correo ayer." },
    { id: "def_8", text: "How long does it take to get there?", translation: "¿Cuánto tiempo toma llegar allá?" },
    { id: "def_9", text: "I need to buy some bread and milk.", translation: "Necesito comprar algo de pan y leche." },
    { id: "def_10", text: "This book is much better than the movie.", translation: "Este libro es mucho mejor que la película." }
  ];

  // Referencias al DOM
  const els = {
    modeBadge: document.getElementById("modeBadge"),
    statBank: document.getElementById("statBank"),
    statDone: document.getElementById("statDone"),
    statFailed: document.getElementById("statFailed"),
    btnThemeToggle: document.getElementById("btnThemeToggle"),
    voiceSelect: document.getElementById("voiceSelect"),
    speedBtns: document.querySelectorAll(".speed-btn"),
    strictModeToggle: document.getElementById("strictModeToggle"),
    btnSpeak: document.getElementById("btnSpeak"),
    btnReviewFailed: document.getElementById("btnReviewFailed"),
    btnOpenImport: document.getElementById("btnOpenImport"),
    answerInput: document.getElementById("answerInput"),
    btnCheck: document.getElementById("btnCheck"),
    btnHint: document.getElementById("btnHint"),
    btnReveal: document.getElementById("btnReveal"),
    btnNext: document.getElementById("btnNext"),
    feedbackBox: document.getElementById("feedbackBox"),
    solutionBox: document.getElementById("solutionBox"),
    importModal: document.getElementById("importModal"),
    btnCloseModal: document.getElementById("btnCloseModal"),
    filterEnabled: document.getElementById("filterEnabled"),
    minWordsInput: document.getElementById("minWordsInput"),
    maxWordsInput: document.getElementById("maxWordsInput"),
    maxItemsInput: document.getElementById("maxItemsInput"),
    pasteTextarea: document.getElementById("pasteTextarea"),
    btnImportReplace: document.getElementById("btnImportReplace"),
    btnImportAppend: document.getElementById("btnImportAppend"),
    fileInput: document.getElementById("fileInput"),
    btnFetchApi: document.getElementById("btnFetchApi"),
    importStatus: document.getElementById("importStatus")
  };

  // Estado solo en memoria (se reinicia al recargar la página)
  let deck = [...DEFAULT_DECK];
  let randomQueue = [];
  let currentItem = null;
  let failedIds = [];
  let reviewMode = false;
  let reviewQueue = [];
  let doneCount = 0;

  const settings = {
    voiceURI: "",
    rate: 1,
    strictMode: false,
    theme: "light"
  };

  const session = {
    attempts: 0,
    solved: false,
    revealed: false,
    hintLevel: 0,
    lastDiff: null,
    hasSpoken: false
  };

  let availableVoices = [];
  let activeUtterance = null;

  // -------------------- Utilidades --------------------
  function focusInputIfDesktop() {
    if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) {
      els.answerInput.focus();
    }
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeQuotes(str) {
    return str
      .replace(/[\u2018\u2019\u2032]/g, "'")
      .replace(/[\u201C\u201D]/g, '"');
  }

  function tokenize(str, strictMode) {
    let clean = normalizeQuotes(str).trim();
    if (!clean) return [];

    if (!strictMode) {
      clean = clean
        .toLowerCase()
        .replace(/[^a-z0-9'\s]/g, " ")
        .replace(/(^|\s)'+|'+(\s|$)/g, " ");
    }

    return clean.split(/\s+/).filter(Boolean);
  }

  function maskWord(word, level) {
    if (level <= 0) return "____";
    const visible = word.slice(0, Math.min(level, word.length));
    const hiddenCount = Math.max(0, word.length - visible.length);
    return visible + "_".repeat(hiddenCount);
  }

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // -------------------- Selección aleatoria --------------------
  function refillRandomQueue(avoidId = null) {
    randomQueue = shuffleArray(deck);
    if (avoidId && randomQueue.length > 1 && randomQueue[randomQueue.length - 1].id === avoidId) {
      const swapIdx = Math.floor(Math.random() * (randomQueue.length - 1));
      const lastIdx = randomQueue.length - 1;
      [randomQueue[lastIdx], randomQueue[swapIdx]] = [randomQueue[swapIdx], randomQueue[lastIdx]];
    }
  }

  function pickNextRandom() {
    if (reviewMode) {
      while (reviewQueue.length > 0) {
        const nextId = reviewQueue.pop();
        const found = deck.find((item) => item.id === nextId);
        if (found) {
          currentItem = found;
          return true;
        }
      }
      reviewMode = false;
      reviewQueue = [];
      alert("Repaso de fallos terminado. Volviendo a frases aleatorias.");
    }

    if (deck.length === 0) {
      currentItem = null;
      return false;
    }

    if (randomQueue.length === 0) {
      refillRandomQueue(currentItem ? currentItem.id : null);
    }

    currentItem = randomQueue.pop();
    return true;
  }

  function resetCurrentTurn() {
    session.attempts = 0;
    session.solved = false;
    session.revealed = false;
    session.hintLevel = 0;
    session.lastDiff = null;
    session.hasSpoken = false;

    els.answerInput.value = "";
    els.feedbackBox.innerHTML = "";
    els.feedbackBox.className = "feedback-box hidden";
    els.solutionBox.innerHTML = "";
    els.solutionBox.classList.add("hidden");

    els.btnCheck.disabled = false;
    els.btnHint.disabled = false;
    els.btnReveal.disabled = false;
    els.btnNext.disabled = true;
    focusInputIfDesktop();
  }

  // -------------------- Motor de voz (Web Speech API) --------------------
  function scoreVoice(v) {
    let s = 0;
    const name = v.name || "";
    const uri = v.voiceURI || "";
    const lang = (v.lang || "").replace("_", "-");

    if (NOVELTY_VOICES.test(name)) s -= 300;
    if (/natural/i.test(name)) s += 150;
    if (/premium/i.test(name)) s += 130;
    if (/enhanced|mejorad/i.test(name)) s += 110;
    if (/google us english|google uk english/i.test(name)) s += 70;
    if (/\b(ava|zoe|samantha|allison|alex|daniel|serena|siri)\b/i.test(name)) s += 35;
    if (v.localService) s += 40;
    if (/network/i.test(`${name} ${uri}`) && !/natural/i.test(name)) s -= 80;
    if (lang === "en-US") s += 20;
    else if (lang === "en-GB") s += 12;

    return s;
  }

  function loadSavedVoice() {
    try {
      settings.voiceURI = localStorage.getItem(VOICE_KEY) || "";
    } catch (_) {
      settings.voiceURI = "";
    }
  }

  function saveSelectedVoice(voiceURI) {
    try {
      localStorage.setItem(VOICE_KEY, voiceURI);
    } catch (_) {}
  }

  function populateVoices() {
    if (!("speechSynthesis" in window)) {
      els.voiceSelect.innerHTML = "<option>TTS no soportado</option>";
      return;
    }

    const voices = window.speechSynthesis
      .getVoices()
      .filter((v) => (v.lang || "").toLowerCase().startsWith("en"));

    voices.sort((a, b) => scoreVoice(b) - scoreVoice(a));

    availableVoices = voices;
    els.voiceSelect.innerHTML = "";

    if (voices.length === 0) {
      els.voiceSelect.innerHTML = "<option value=''>Voz predeterminada (en-US)</option>";
      return;
    }

    voices.forEach((voice) => {
      const opt = document.createElement("option");
      const cleanLang = (voice.lang || "en-US").replace("_", "-");
      opt.value = voice.voiceURI;
      opt.textContent = `${voice.name} (${cleanLang})`;
      els.voiceSelect.appendChild(opt);
    });

    const currentExists = voices.some((v) => v.voiceURI === settings.voiceURI);
    if (currentExists) {
      els.voiceSelect.value = settings.voiceURI;
    } else {
      settings.voiceURI = voices[0].voiceURI;
      els.voiceSelect.value = voices[0].voiceURI;
    }
  }

  function speakText(text) {
    if (!text || !("speechSynthesis" in window)) return;

    const synth = window.speechSynthesis;
    const cleanText = text === "i" ? "I" : text;

    if (synth.paused) {
      synth.resume();
    }

    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    if (availableVoices.length === 0) {
      populateVoices();
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = "en-US";
    utterance.rate = settings.rate;

    const chosen = availableVoices.find((v) => v.voiceURI === settings.voiceURI);
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = (chosen.lang || "en-US").replace("_", "-");
    }

    utterance.onend = () => {
      activeUtterance = null;
    };
    utterance.onerror = (e) => {
      console.warn("Error TTS:", e.error);
      activeUtterance = null;
    };

    activeUtterance = utterance;
    synth.speak(utterance);
  }

  function speakCurrent() {
    if (!currentItem) return;
    session.hasSpoken = true;
    speakText(currentItem.text);
  }

  // -------------------- Validación y Diff --------------------
  function computeDiff(expectedTokens, userTokens) {
    if (typeof window.Diff !== "undefined" && typeof window.Diff.diffArrays === "function") {
      return window.Diff.diffArrays(expectedTokens, userTokens);
    }

    const fallback = [];
    const maxLen = Math.max(expectedTokens.length, userTokens.length);
    for (let i = 0; i < maxLen; i++) {
      if (expectedTokens[i] === userTokens[i]) {
        fallback.push({ value: [expectedTokens[i]] });
      } else {
        if (expectedTokens[i] !== undefined) fallback.push({ removed: true, value: [expectedTokens[i]] });
        if (userTokens[i] !== undefined) fallback.push({ added: true, value: [userTokens[i]] });
      }
    }
    return fallback;
  }

  function renderDiff(diffParts, hintLevel) {
    const htmlTokens = [];
    const allowWordAudio = hintLevel > 0;

    diffParts.forEach((part) => {
      part.value.forEach((word) => {
        if (part.added) {
          htmlTokens.push(`<span class="tok tok-err">${escapeHtml(word)}</span>`);
        } else if (part.removed) {
          const masked = maskWord(word, hintLevel);
          if (allowWordAudio) {
            htmlTokens.push(
              `<button type="button" class="tok tok-miss tok-playable" data-word="${escapeHtml(word)}" title="Escuchar esta palabra">${escapeHtml(masked)}</button>`
            );
          } else {
            htmlTokens.push(`<span class="tok tok-miss">${escapeHtml(masked)}</span>`);
          }
        } else {
          if (allowWordAudio) {
            htmlTokens.push(
              `<button type="button" class="tok tok-ok tok-playable" data-word="${escapeHtml(word)}" title="Escuchar esta palabra">${escapeHtml(word)}</button>`
            );
          } else {
            htmlTokens.push(`<span class="tok tok-ok">${escapeHtml(word)}</span>`);
          }
        }
      });
    });

    const audioHintLegend = allowWordAudio
      ? "<span>Clic en cada palabra para escucharla sola</span>"
      : "";

    els.feedbackBox.innerHTML = `
      <div>${htmlTokens.join(" ")}</div>
      <div class="feedback-legend">
        <span>Verde: correcto</span>
        <span>Rojo tachado: sobra o mal escrito</span>
        <span>Recuadro punteado: palabra faltante</span>
        ${audioHintLegend}
      </div>
    `;
    els.feedbackBox.className = "feedback-box";
  }

  function markAsFailed(itemId) {
    if (!failedIds.includes(itemId)) {
      failedIds.push(itemId);
    }
  }

  function checkAnswer() {
    if (!currentItem || session.solved || session.revealed) return;

    const userRaw = els.answerInput.value.trim();
    if (!userRaw) {
      speakCurrent();
      return;
    }

    const expectedTokens = tokenize(currentItem.text, settings.strictMode);
    const userTokens = tokenize(userRaw, settings.strictMode);
    const diffParts = computeDiff(expectedTokens, userTokens);
    const isPerfect =
      expectedTokens.length > 0 && diffParts.every((part) => !part.added && !part.removed);

    session.attempts += 1;
    session.lastDiff = diffParts;

    if (isPerfect) {
      session.solved = true;
      doneCount += 1;

      if (reviewMode) {
        failedIds = failedIds.filter((id) => id !== currentItem.id);
      }

      els.feedbackBox.innerHTML = `<strong>Correcto:</strong> ${escapeHtml(currentItem.text)}`;
      els.feedbackBox.className = "feedback-box perfect";

      if (currentItem.translation) {
        els.solutionBox.innerHTML = `<span class="solution-translation">${escapeHtml(currentItem.translation)}</span>`;
        els.solutionBox.classList.remove("hidden");
      }

      els.btnCheck.disabled = true;
      els.btnHint.disabled = true;
      els.btnReveal.disabled = true;
      els.btnNext.disabled = false;
      updateUI();
    } else {
      if (session.attempts === 1) {
        markAsFailed(currentItem.id);
      }

      renderDiff(diffParts, session.hintLevel);
      els.btnNext.disabled = false;
      updateUI();
      focusInputIfDesktop();
    }
  }

  function giveHint() {
    if (!currentItem || session.solved || session.revealed) return;

    session.hintLevel += 1;

    if (session.lastDiff) {
      renderDiff(session.lastDiff, session.hintLevel);
    } else {
      const expectedTokens = tokenize(currentItem.text, settings.strictMode);
      const allMissing = [{ removed: true, value: expectedTokens }];
      renderDiff(allMissing, session.hintLevel);
    }

    focusInputIfDesktop();
  }

  function revealAnswer() {
    if (!currentItem) return;

    if (!session.solved && !session.revealed) {
      session.revealed = true;
      markAsFailed(currentItem.id);
      updateUI();
    }

    const transHtml = currentItem.translation
      ? `<span class="solution-translation">${escapeHtml(currentItem.translation)}</span>`
      : "";

    els.solutionBox.innerHTML = `
      <strong>Frase correcta:</strong> ${escapeHtml(currentItem.text)}
      ${transHtml}
    `;
    els.solutionBox.classList.remove("hidden");

    els.btnCheck.disabled = true;
    els.btnHint.disabled = true;
    els.btnReveal.disabled = true;
    els.btnNext.disabled = false;
  }

  function nextSentence() {
    pickNextRandom();
    resetCurrentTurn();
    updateUI();
    speakCurrent();
  }

  function toggleReviewMode() {
    if (reviewMode) {
      reviewMode = false;
      reviewQueue = [];
      pickNextRandom();
      resetCurrentTurn();
      updateUI();
      return;
    }

    const deckIds = new Set(deck.map((d) => d.id));
    failedIds = failedIds.filter((id) => deckIds.has(id));

    if (failedIds.length === 0) {
      alert("No hay frases falladas en esta sesión.");
      return;
    }

    reviewMode = true;
    reviewQueue = shuffleArray(failedIds);
    pickNextRandom();
    resetCurrentTurn();
    updateUI();
    speakCurrent();
  }

  // -------------------- Carga de frases --------------------
  function getImportConfig() {
    const useFilter = els.filterEnabled.checked;
    const minWords = Math.max(1, parseInt(els.minWordsInput.value, 10) || 4);
    const maxWords = Math.max(minWords, parseInt(els.maxWordsInput.value, 10) || 12);
    const maxItems = Math.min(
      HARD_MAX_ITEMS,
      Math.max(1, parseInt(els.maxItemsInput.value, 10) || 2000)
    );
    return { useFilter, minWords, maxWords, maxItems };
  }

  function parsePrecleanedText(rawText) {
    const lines = rawText.split(/\r?\n/);
    const parsed = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const sep = line.indexOf("|");
      if (sep !== -1) {
        const text = line.slice(0, sep).trim();
        if (!text) continue;
        parsed.push({
          id: `f_${i}`,
          text,
          translation: line.slice(sep + 1).trim()
        });
      } else {
        parsed.push({
          id: `f_${i}`,
          text: line,
          translation: ""
        });
      }
    }

    return parsed;
  }

  function parseRawEntries(rawText, { isTsvFile = false, applyFilters = true } = {}) {
    const config = getImportConfig();
    const useFilter = applyFilters && config.useFilter;
    const maxItems = applyFilters ? config.maxItems : HARD_MAX_ITEMS;

    const lines = rawText.split(/\r?\n/);
    const seen = new Set();
    const parsed = [];
    let discardedByLength = 0;

    for (let i = 0; i < lines.length; i++) {
      if (parsed.length >= maxItems) break;

      const line = lines[i].trim();
      if (!line) continue;

      let text = "";
      let translation = "";

      if (isTsvFile && line.includes("\t")) {
        const cols = line.split("\t").map((c) => c.trim());
        if (cols.length >= 4 && /^\d+$/.test(cols[0]) && /^\d+$/.test(cols[2])) {
          text = cols[1];
          translation = cols[3];
        } else if (cols.length >= 3 && (/^\d+$/.test(cols[0]) || cols[1].length <= 4)) {
          if (cols[1].length === 3 && cols[1].toLowerCase() !== "eng") continue;
          text = cols[2];
          translation = cols[3] || "";
        } else if (cols.length === 2) {
          text = cols[0];
          translation = cols[1];
        } else {
          text = cols[0];
        }
      } else if (line.includes("|")) {
        const [left, ...rest] = line.split("|");
        text = left.trim();
        translation = rest.join("|").trim();
      } else {
        text = line;
      }

      text = normalizeQuotes(text).replace(/\s+/g, " ").trim();
      if (!text) continue;

      const wordCount = text.split(" ").filter(Boolean).length;
      if (useFilter && (wordCount < config.minWords || wordCount > config.maxWords)) {
        discardedByLength += 1;
        continue;
      }

      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      parsed.push({
        id: `s_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        text,
        translation
      });
    }

    return { parsed, discardedByLength };
  }

  function applyImportedItems(items, replaceMode, discardedCount) {
    if (items.length === 0) {
      els.importStatus.textContent =
        "No se encontraron frases válidas con el filtro actual. Revisa el mínimo/máximo de palabras.";
      return;
    }

    if (replaceMode) {
      deck = items;
      failedIds = [];
      reviewMode = false;
      reviewQueue = [];
    } else {
      const existingKeys = new Set(deck.map((d) => d.text.toLowerCase()));
      const uniqueNew = items.filter((it) => !existingKeys.has(it.text.toLowerCase()));
      deck = [...deck, ...uniqueNew].slice(0, HARD_MAX_ITEMS);
    }

    refillRandomQueue();
    pickNextRandom();
    resetCurrentTurn();
    updateUI();

    els.importStatus.textContent = `Cargadas ${items.length} frases (${discardedCount} descartadas por longitud). Banco activo: ${deck.length}.`;
  }

  async function loadExternalDeck() {
    try {
      const res = await fetch(DEFAULT_FILE_PATH);
      if (!res.ok) return false;
      const rawText = await res.text();
      const parsed = parsePrecleanedText(rawText);
      if (parsed.length > 0) {
        deck = parsed;
        return true;
      }
    } catch (_) {
      console.info("No se pudo cargar data/tatoeba_limpio.txt automáticamente (normal si abres el HTML con doble clic).");
    }
    return false;
  }

  async function fetchDummyJsonQuotes() {
    els.importStatus.textContent = "Consultando DummyJSON...";
    els.btnFetchApi.disabled = true;

    try {
      const randomSkip = Math.floor(Math.random() * 100);
      const res = await fetch(`https://dummyjson.com/quotes?limit=30&skip=${randomSkip}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const rawLines = (data.quotes || []).map((q) => q.quote).join("\n");
      const { parsed, discardedByLength } = parseRawEntries(rawLines);
      applyImportedItems(parsed, true, discardedByLength);
    } catch (err) {
      console.error(err);
      els.importStatus.textContent =
        "No se pudo conectar con la API pública. Verifica tu conexión o usa el pegado masivo.";
    } finally {
      els.btnFetchApi.disabled = false;
    }
  }

  // -------------------- Tema claro / oscuro --------------------
  function loadTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      settings.theme = saved === "dark" ? "dark" : "light";
    } catch (_) {
      settings.theme = "light";
    }
    applyTheme(settings.theme);
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    if (els.btnThemeToggle) {
      els.btnThemeToggle.textContent = isDark ? "Modo claro" : "Modo oscuro";
      els.btnThemeToggle.setAttribute("aria-pressed", String(isDark));
    }
  }

  function toggleTheme() {
    settings.theme = settings.theme === "dark" ? "light" : "dark";
    applyTheme(settings.theme);
    try {
      localStorage.setItem(THEME_KEY, settings.theme);
    } catch (_) {}
    focusInputIfDesktop();
  }

  // -------------------- Renderizado general --------------------
  function updateUI() {
    els.statBank.textContent = String(deck.length);
    els.statDone.textContent = String(doneCount);
    els.statFailed.textContent = String(failedIds.length);

    els.btnReviewFailed.textContent = reviewMode
      ? "Salir de repaso"
      : `Repasar fallos (${failedIds.length})`;

    els.modeBadge.textContent = reviewMode ? "Repaso de fallos" : "Aleatorio";
    els.modeBadge.className = reviewMode ? "badge badge-review" : "badge badge-normal";

    els.strictModeToggle.checked = settings.strictMode;
    els.speedBtns.forEach((btn) => {
      btn.classList.toggle("active", parseFloat(btn.dataset.rate) === settings.rate);
    });
  }

  // -------------------- Eventos --------------------
  function bindEvents() {
    els.btnThemeToggle.addEventListener("click", toggleTheme);

    els.btnSpeak.addEventListener("click", () => {
      speakCurrent();
      focusInputIfDesktop();
    });

    els.feedbackBox.addEventListener("click", (e) => {
      const tokenBtn = e.target.closest(".tok-playable[data-word]");
      if (!tokenBtn) return;
      speakText(tokenBtn.dataset.word);
      focusInputIfDesktop();
    });

    els.btnCheck.addEventListener("click", checkAnswer);
    els.btnHint.addEventListener("click", giveHint);
    els.btnReveal.addEventListener("click", revealAnswer);
    els.btnNext.addEventListener("click", nextSentence);
    els.btnReviewFailed.addEventListener("click", toggleReviewMode);

    els.voiceSelect.addEventListener("change", () => {
      settings.voiceURI = els.voiceSelect.value;
      saveSelectedVoice(settings.voiceURI);
      speakCurrent();
    });

    els.speedBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        settings.rate = parseFloat(btn.dataset.rate);
        updateUI();
        speakCurrent();
      });
    });

    els.strictModeToggle.addEventListener("change", () => {
      settings.strictMode = els.strictModeToggle.checked;
    });

    // Modal
    els.btnOpenImport.addEventListener("click", () => {
      els.importStatus.textContent = "";
      els.importModal.classList.remove("hidden");
      focusInputIfDesktop();
    });

    els.btnCloseModal.addEventListener("click", () => {
      els.importModal.classList.add("hidden");
      focusInputIfDesktop();
    });

    els.importModal.addEventListener("click", (e) => {
      if (e.target === els.importModal) {
        els.importModal.classList.add("hidden");
      }
    });

    els.btnImportReplace.addEventListener("click", () => {
      const { parsed, discardedByLength } = parseRawEntries(els.pasteTextarea.value);
      applyImportedItems(parsed, true, discardedByLength);
    });

    els.btnImportAppend.addEventListener("click", () => {
      const { parsed, discardedByLength } = parseRawEntries(els.pasteTextarea.value);
      applyImportedItems(parsed, false, discardedByLength);
    });

    els.fileInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const isTsv = file.name.toLowerCase().endsWith(".tsv");
      const reader = new FileReader();
      reader.onload = () => {
        const { parsed, discardedByLength } = parseRawEntries(String(reader.result || ""), {
          isTsvFile: isTsv,
          applyFilters: true
        });
        applyImportedItems(parsed, true, discardedByLength);
        els.fileInput.value = "";
      };
      reader.readAsText(file, "UTF-8");
    });

    els.btnFetchApi.addEventListener("click", fetchDummyJsonQuotes);

    // Atajos de teclado globales
    document.addEventListener("keydown", (e) => {
      const modalOpen = !els.importModal.classList.contains("hidden");
      if (modalOpen) {
        if (e.key === "Escape") els.importModal.classList.add("hidden");
        return;
      }

      if (e.ctrlKey && e.code === "Space") {
        e.preventDefault();
        speakCurrent();
      } else if (e.ctrlKey && e.key === "ArrowRight") {
        e.preventDefault();
        revealAnswer();
      } else if (e.key === "Enter" && document.activeElement === els.answerInput) {
        e.preventDefault();
        if (!session.solved && !session.revealed) {
          checkAnswer();
        }
      }
    });
  }

  // -------------------- Inicialización --------------------
  async function init() {
    loadTheme();
    loadSavedVoice();
    bindEvents();

    if ("speechSynthesis" in window) {
      populateVoices();
      window.speechSynthesis.onvoiceschanged = populateVoices;
      setTimeout(() => {
        if (availableVoices.length === 0) populateVoices();
      }, 500);
    }

    refillRandomQueue();
    pickNextRandom();
    resetCurrentTurn();
    updateUI();

    const loadedExternal = await loadExternalDeck();
    if (loadedExternal) {
      refillRandomQueue();
      if (!session.hasSpoken && session.attempts === 0 && !els.answerInput.value.trim()) {
        pickNextRandom();
        resetCurrentTurn();
      }
      updateUI();
    }
  }

  init();
})();