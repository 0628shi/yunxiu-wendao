/* 云岫问道 · 界面与交互（无第三方依赖） */
(function () {
  "use strict";

  var E = window.YunxiuEngine;
  if (!E) return;
  var Game = E.Game;

  var SAVE_KEY = "yunxiu-wendao-save-v1";
  var APP_VERSION = "1.6.0";
  var JOURNAL_VISIBLE = 20;
  var app = {
    state: null,
    now: 0,
    tab: "practice",
    modalOpen: false,
    modalKind: "",
    lastFocus: null,
    pendingOffline: null,
    dirty: false,
    lastSave: 0,
    toastTimer: null,
    resetTimer: null,
    resetArmed: false,
    adventureMode: "adventure",
    caveMode: "choose",
    sectTab: "tasks",
    panelTab: "overview",
    originDraft: null,
    sound: null
  };

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }
  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }
  function byId(id) { return document.getElementById(id); }
  function setText(node, value) {
    if (node && node.textContent !== value) node.textContent = value;
  }
  function setDisabled(node, disabled) {
    if (node && node.disabled !== !!disabled) node.disabled = !!disabled;
  }
  function toggleClass(node, name, on) {
    if (node) node.classList.toggle(name, !!on);
  }
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function reducedMotion() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (err) {
      return false;
    }
  }

  /* ---------- 首页：天地灵气汇聚（SVG 光点，随页面可见性启停） ---------- */
  var QI_TARGET_X = 196;
  var QI_TARGET_Y = 118;
  // 光点从天空、山壁与地面四周出发，沿弧线汇入丹田。
  var QI_STARTS = [
    [50, 22], [95, 12], [145, 10], [245, 10], [296, 15], [344, 28],
    [356, 74], [350, 132], [340, 188], [310, 238], [262, 246], [220, 250],
    [170, 248], [128, 242], [86, 234], [48, 198], [38, 150], [40, 94]
  ];
  var qiFlow = { ready: false, motes: [], raf: 0, lastTs: 0 };

  function resetQiMote(mote, spread) {
    var start = QI_STARTS[Math.floor(Math.random() * QI_STARTS.length)];
    mote.sx = start[0] + (Math.random() * 10 - 5);
    mote.sy = start[1] + (Math.random() * 8 - 4);
    mote.t = spread ? Math.random() : 0;
    mote.dur = 5.2 + Math.random() * 5.2;
    mote.r = 1.05 + Math.random() * 1.35;
    var dx = QI_TARGET_X - mote.sx;
    var dy = QI_TARGET_Y - mote.sy;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var bend = (Math.random() * 2 - 1) * 0.3;
    mote.c1x = mote.sx + dx * 0.3 - (dy / len) * len * bend * 0.55;
    mote.c1y = mote.sy + dy * 0.3 + (dx / len) * len * bend * 0.55;
    mote.c2x = mote.sx + dx * 0.72 - (dy / len) * len * bend * 0.35;
    mote.c2y = mote.sy + dy * 0.72 + (dx / len) * len * bend * 0.35;
    mote.node.setAttribute("r", mote.r.toFixed(2));
  }

  function placeQiMote(mote) {
    var t = mote.t;
    var u = 1 - t;
    var x = u * u * u * mote.sx + 3 * u * u * t * mote.c1x + 3 * u * t * t * mote.c2x + t * t * t * QI_TARGET_X;
    var y = u * u * u * mote.sy + 3 * u * u * t * mote.c1y + 3 * u * t * t * mote.c2y + t * t * t * QI_TARGET_Y;
    mote.node.setAttribute("cx", x.toFixed(1));
    mote.node.setAttribute("cy", y.toFixed(1));
    mote.node.setAttribute("opacity", (Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 0.9).toFixed(2));
  }

  function qiFlowStep(ts) {
    qiFlow.raf = 0;
    if (!qiFlow.ready || reducedMotion() || app.tab !== "practice" || document.hidden ||
        !app.state || app.state.cultivating === false) {
      qiFlow.lastTs = 0;
      return;
    }
    var dt = qiFlow.lastTs ? Math.min(0.05, (ts - qiFlow.lastTs) / 1000) : 0;
    qiFlow.lastTs = ts;
    if (dt > 0) {
      qiFlow.motes.forEach(function (mote) {
        mote.t += dt / mote.dur;
        if (mote.t >= 1) resetQiMote(mote, false);
        placeQiMote(mote);
      });
    }
    qiFlow.raf = window.requestAnimationFrame(qiFlowStep);
  }

  function startQiFlow() {
    if (!qiFlow.ready || reducedMotion() || qiFlow.raf) return;
    if (document.hidden || app.tab !== "practice") return;
    if (!app.state || app.state.cultivating === false) return;
    qiFlow.lastTs = 0;
    qiFlow.raf = window.requestAnimationFrame(qiFlowStep);
  }

  function stopQiFlow() {
    if (qiFlow.raf) {
      window.cancelAnimationFrame(qiFlow.raf);
      qiFlow.raf = 0;
    }
    qiFlow.lastTs = 0;
  }

  function initHeroQi() {
    var root = byId("qiFlow");
    if (!root || qiFlow.ready) return;
    qiFlow.motes = [];
    for (var i = 0; i < 28; i++) {
      var node = document.createElementNS(root.namespaceURI, "circle");
      node.setAttribute("class", "qi-mote-flow");
      node.setAttribute("fill", "url(#heroMote)");
      node.setAttribute("aria-hidden", "true");
      root.appendChild(node);
      var mote = { node: node, sx: 0, sy: 0, c1x: 0, c1y: 0, c2x: 0, c2y: 0, t: 0, dur: 7, r: 1.5 };
      resetQiMote(mote, true);
      placeQiMote(mote);
      if (reducedMotion()) node.setAttribute("opacity", "0.34");
      qiFlow.motes.push(mote);
    }
    qiFlow.ready = true;
    if (!reducedMotion()) startQiFlow();
  }

  /* ---------- 本机存储与 Android 桥 ---------- */
  function bridge(method, arg) {
    var b = window.YunxiuAndroid;
    if (!b || typeof b[method] !== "function") return undefined;
    try {
      return arguments.length > 1 ? b[method](arg) : b[method]();
    } catch (err) {
      return undefined;
    }
  }
  function readSave() {
    var raw = bridge("loadGame");
    if (typeof raw === "string" && raw.length > 1) return raw;
    try { return window.localStorage.getItem(SAVE_KEY); } catch (err) { return null; }
  }
  function writeSave() {
    if (!app.state) return;
    var json = JSON.stringify(app.state);
    bridge("saveGame", json);
    try { window.localStorage.setItem(SAVE_KEY, json); } catch (err) { /* 只用 SharedPreferences 也可 */ }
    app.lastSave = Date.now();
    app.dirty = false;
  }
  function clearSave() {
    bridge("clearGame");
    try { window.localStorage.removeItem(SAVE_KEY); } catch (err) { /* ignore */ }
  }
  function markDirty() {
    app.dirty = true;
    if (Date.now() - app.lastSave > 4500) {
      writeSave();
    }
  }
  function vibrate(ms) {
    if (!app.state || !app.state.settings.haptic) return;
    var res = bridge("vibrate", ms);
    if (res === undefined && navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (err) { /* ignore */ }
    }
  }

  /* ---------- 数字与时间 ---------- */
  function trimFixed(value, digits) {
    var s = value.toFixed(digits);
    if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return s;
  }
  function compact(value) {
    if (!isFinite(value)) return "∞";
    var abs = Math.abs(value);
    if (abs < 10000) return fmtAmount(value);
    var units = [[1e20, "垓"], [1e16, "京"], [1e12, "兆"], [1e8, "亿"], [1e4, "万"]];
    for (var i = 0; i < units.length; i++) {
      if (abs >= units[i][0]) {
        var scaled = value / units[i][0];
        var digits = Math.abs(scaled) < 10 ? 2 : (Math.abs(scaled) < 100 ? 1 : 0);
        return trimFixed(scaled, digits) + units[i][1];
      }
    }
    return String(value);
  }
  function fmtAmount(value) {
    if (typeof value !== "number" || !isFinite(value)) return "∞";
    var abs = Math.abs(value);
    if (abs >= 10000) return compact(value);
    if (abs >= 1000) return Math.round(value).toLocaleString("zh-CN");
    return trimFixed(value, 1);
  }
  function fmtInt(value) {
    if (typeof value !== "number" || !isFinite(value)) return "∞";
    if (Math.abs(value) >= 10000) return compact(value);
    return Math.round(value).toLocaleString("zh-CN");
  }
  function fmtRate(value) {
    if (!isFinite(value)) return "∞";
    var abs = Math.abs(value);
    if (abs >= 10000) return compact(value);
    if (abs >= 1000) return trimFixed(value, 0);
    if (abs >= 10) return trimFixed(value, 1);
    if (abs >= 0.01) return trimFixed(value, 2);
    if (abs === 0) return "0";
    return trimFixed(value, 3);
  }
  function fmtDuration(seconds, short) {
    seconds = Math.max(0, seconds);
    var total = Math.round(seconds);
    if (total < 60) return total + " 秒";
    if (total < 3600) {
      var m = Math.floor(total / 60);
      var s = total % 60;
      if (short) return m + " 分钟";
      return m + " 分 " + s + " 秒";
    }
    if (total < 86400) {
      var h = Math.floor(total / 3600);
      var mm = Math.floor((total % 3600) / 60);
      if (short || mm === 0) return h + " 小时" + (mm && !short ? " " + mm + " 分" : "");
      return h + " 小时 " + mm + " 分";
    }
    var d = Math.floor(total / 86400);
    var hh = Math.floor((total % 86400) / 3600);
    return d + " 日" + (hh ? " " + hh + " 小时" : "");
  }
  function fmtClockMs(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    if (m >= 60) {
      var h = Math.floor(m / 60);
      m = m % 60;
      return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    }
    return m + ":" + String(s).padStart(2, "0");
  }
  function formatDurationShort(seconds) {
    if (seconds < 60) return seconds + " 秒";
    if (seconds < 3600) return Math.round(seconds / 60) + " 分钟";
    return Math.round(seconds / 3600) + " 小时";
  }
  function formatStamp(at, state) {
    var day = Math.floor(Math.max(0, at - state.createdAt) / 86400000) + 1;
    var d = new Date(at);
    var hh = String(d.getHours()).padStart(2, "0");
    var mm = String(d.getMinutes()).padStart(2, "0");
    return "第 " + day + " 日 · " + hh + ":" + mm;
  }
  function capHours(effects) {
    return Math.round(effects.offlineCapSeconds / 3600);
  }
  function effPercent(effects) {
    return Math.round(effects.offlineEfficiency * 100);
  }

  /* ---------- 清音（WebAudio 合成，不加载外部音频） ---------- */
  var Sound = {
    ctx: null,
    lastTap: 0,
    ensure: function () {
      if (!app.state || !app.state.settings.sound) return null;
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { this.ctx = new AC(); } catch (err) { return null; }
      }
      if (this.ctx.state === "suspended") {
        try { this.ctx.resume(); } catch (err) { /* ignore */ }
      }
      return this.ctx;
    },
    tone: function (freq, startOffset, duration, gainValue, type) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var t0 = ctx.currentTime + (startOffset || 0);
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type || "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(gainValue || 0.03, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (duration || 0.3));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + (duration || 0.3) + 0.03);
      } catch (err) { /* 没有音频也不影响修行 */ }
    },
    tap: function () {
      var now = Date.now();
      if (now - this.lastTap < 65) return;
      this.lastTap = now;
      var notes = [523.25, 587.33, 659.25, 783.99];
      var freq = notes[Math.floor(Math.random() * notes.length)];
      this.tone(freq, 0, 0.22, 0.018, "sine");
    },
    buy: function () { this.tone(392, 0, 0.22, 0.026, "triangle"); this.tone(523.25, 0.085, 0.28, 0.021, "sine"); },
    harvest: function () { this.tone(293.66, 0, 0.18, 0.024, "triangle"); this.tone(440, 0.06, 0.22, 0.018, "sine"); },
    craft: function () { this.tone(440, 0, 0.35, 0.026, "sine"); this.tone(659.25, 0.11, 0.45, 0.022, "sine"); },
    travelStart: function () { this.tone(329.63, 0, 0.4, 0.025, "sine"); this.tone(493.88, 0.14, 0.4, 0.018, "triangle"); },
    travelBack: function () { this.tone(523.25, 0, 0.38, 0.024, "sine"); this.tone(659.25, 0.1, 0.4, 0.02, "sine"); this.tone(783.99, 0.2, 0.5, 0.016, "triangle"); },
    breakthrough: function () {
      var seq = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < seq.length; i++) {
        this.tone(seq[i], i * 0.13, 0.78, 0.032 - i * 0.003, i > 1 ? "sine" : "triangle");
        this.tone(seq[i] / 2, i * 0.13, 0.6, 0.012, "sine");
      }
    },
    clash: function () {
      this.tone(196, 0, 0.24, 0.028, "triangle");
      this.tone(146.83, 0.055, 0.3, 0.022, "sine");
    },
    battleWin: function () {
      this.tone(392, 0, 0.3, 0.028, "triangle");
      this.tone(523.25, 0.1, 0.4, 0.024, "sine");
      this.tone(659.25, 0.2, 0.55, 0.02, "sine");
    },
    battleLose: function () {
      this.tone(246.94, 0, 0.42, 0.025, "sine");
      this.tone(196, 0.12, 0.5, 0.02, "triangle");
    }
  };

  /* ---------- 轻提示与焦点 ---------- */
  function toast(message) {
    var node = byId("toast");
    if (!node) return;
    setText(node, message);
    node.classList.add("is-visible");
    if (app.toastTimer) window.clearTimeout(app.toastTimer);
    app.toastTimer = window.setTimeout(function () { node.classList.remove("is-visible"); }, 2300);
  }
  function announce(message) {
    var node = byId("srAnnouncer");
    if (!node) return;
    node.textContent = "";
    window.setTimeout(function () { node.textContent = message; }, 30);
  }
  function modalFocusable() {
    return $all("#modalRoot .modal-sheet button, #modalRoot .modal-sheet [href], #modalRoot .modal-sheet input, #modalRoot .modal-sheet [tabindex]:not([tabindex='-1'])")
      .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
  }
  function setBackgroundHidden(hidden) {
    [".topbar", ".resource-strip", ".main-scroll", ".bottom-nav"].forEach(function (sel) {
      var node = $(sel);
      if (!node) return;
      if (hidden) node.setAttribute("aria-hidden", "true");
      else node.removeAttribute("aria-hidden");
    });
  }
  function openModal(html, kind) {
    if (!app.modalOpen) app.lastFocus = document.activeElement;
    app.modalOpen = true;
    app.modalKind = kind || "info";
    var root = byId("modalRoot");
    root.innerHTML = html;
    setBackgroundHidden(true);
    window.setTimeout(function () {
      var target = $("#modalRoot [data-autofocus]") || modalFocusable()[0];
      if (target) {
        try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
      }
    }, 40);
  }
  function closeModal() {
    if (!app.modalOpen) return;
    if (app.modalKind === "origin" && app.state && !app.state.traits.chosen) {
      toast("先择一词条，再启道途");
      announce("请先选择一枚本命词条。");
      return;
    }
    if (app.resetTimer) { window.clearTimeout(app.resetTimer); app.resetTimer = null; }
    app.resetArmed = false;
    byId("modalRoot").innerHTML = "";
    app.modalOpen = false;
    app.modalKind = "";
    setBackgroundHidden(false);
    var pending = app.pendingOffline;
    app.pendingOffline = null;
    if (pending) {
      openOfflineModal(pending);
      return;
    }
    if (app.state && !app.state.traits.chosen) {
      openOriginModal(true);
      return;
    }
    if (app.lastFocus && document.documentElement.contains(app.lastFocus) && !app.lastFocus.disabled) {
      try { app.lastFocus.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
    app.lastFocus = null;
    updateLive(Date.now());
  }

  function modalShell(kind, titleId, extraClass, body, opts) {
    opts = opts || {};
    var close = opts.noClose ? "" :
      '<button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">' +
        '<svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg></button>';
    return '<div class="modal-backdrop">' +
      '<section class="modal-sheet ' + extraClass + '" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
        close + body +
      '</section></div>';
  }

  /* ---------- 弹层内容 ---------- */
  function openSettingsModal() {
    var s = app.state;
    var body =
      '<p class="modal-kicker">竹隐小庐 · 手札</p>' +
      '<h3 id="settingsTitle">庐中杂记</h3>' +
      '<p class="modal-lede">把声音与震动调成你喜欢的样子。修行不急，此间常开。</p>' +
      '<div class="setting-row">' +
        '<div class="setting-copy"><strong>山间清音</strong><span>吐纳、采药与破境时的轻声回响</span></div>' +
        '<button class="switch" type="button" role="switch" data-action="setting-sound" aria-label="山间清音" aria-checked="' + (s.settings.sound ? "true" : "false") + '"></button>' +
      '</div>' +
      '<div class="setting-row">' +
        '<div class="setting-copy"><strong>轻触回响</strong><span>按动按钮与破境时的轻微震动</span></div>' +
        '<button class="switch" type="button" role="switch" data-action="setting-haptic" aria-label="轻触回响" aria-checked="' + (s.settings.haptic ? "true" : "false") + '"></button>' +
      '</div>' +
      '<p class="about-note">此间不联网、无广告，所有进度只保存在这台设备上。退出山门后，修行仍会按当前修炼速度自行运转；灵田里的青元草也会照常生长，等你回来采收。</p>' +
      '<button class="reset-btn" type="button" data-action="reset-save">散功重修</button>' +
      '<p class="version-line">云岫问道 · v' + APP_VERSION + ' · 传统修仙放置</p>';
    openModal(modalShell("settings", "settingsTitle", "", body), "settings");
  }
  function syncSettingsControls() {
    if (!app.state) return;
    var s = app.state.settings;
    var soundSwitch = $('[data-action="setting-sound"]');
    if (soundSwitch) soundSwitch.setAttribute("aria-checked", s.sound ? "true" : "false");
    var hapticSwitch = $('[data-action="setting-haptic"]');
    if (hapticSwitch) hapticSwitch.setAttribute("aria-checked", s.haptic ? "true" : "false");
    applyQuickSoundUI();
  }
  function applyQuickSoundUI() {
    if (!app.state) return;
    var btn = byId("quickSoundBtn");
    var icon = byId("quickSoundIcon");
    var on = !!app.state.settings.sound;
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "关闭清音" : "开启清音");
    }
    if (icon) icon.setAttribute("href", on ? "#icon-sound-on" : "#icon-sound-off");
  }
  function toggleSound() {
    var s = app.state;
    s.settings.sound = !s.settings.sound;
    markDirty();
    applyQuickSoundUI();
    syncSettingsControls();
    if (s.settings.sound) Sound.buy();
    toast(s.settings.sound ? "清音已启" : "清音已静");
    updateLive(Date.now());
  }
  function toggleSetting(which) {
    var s = app.state;
    if (which === "sound") {
      s.settings.sound = !s.settings.sound;
      if (s.settings.sound) Sound.buy();
    } else {
      s.settings.haptic = !s.settings.haptic;
      if (s.settings.haptic) vibrate(12);
    }
    markDirty();
    syncSettingsControls();
  }
  function disarmReset() {
    app.resetArmed = false;
    var btn = $('[data-action="reset-save"]');
    if (btn) {
      btn.classList.remove("is-armed");
      btn.textContent = "散功重修";
    }
  }
  function resetSaveFlow(button) {
    if (!app.resetArmed) {
      app.resetArmed = true;
      button.classList.add("is-armed");
      button.textContent = "再点一次，散去此世修为";
      if (app.resetTimer) window.clearTimeout(app.resetTimer);
      app.resetTimer = window.setTimeout(disarmReset, 5000);
      return;
    }
    if (app.resetTimer) { window.clearTimeout(app.resetTimer); app.resetTimer = null; }
    app.resetArmed = false;
    clearSave();
    app.pendingOffline = null;
    closeModal();
    var now = Date.now();
    app.state = Game.createState(now);
    app.now = now;
    app.pendingOffline = null;
    app.tab = "practice";
    app.adventureMode = "adventure";
    app.caveMode = "choose";
    app.panelTab = "overview";
    app.sectTab = "tasks";
    app.originDraft = null;
    renderAll();
    switchTab("practice", false);
    writeSave();
    toast("前尘已散，重新入山");
    announce("已重修。当前境界炼气一层。");
    openOriginModal(true);
  }

  function offlineNotes(summary) {
    var h = Math.round(summary.capSeconds / 3600);
    var notes = [
      "此次按 " + Math.round(summary.efficiency * 100) + "% 结算；闭关上限 " + h + " 小时。功法的修炼速度加成在离线时同样生效。",
      "修为止于当前境界，不在闭关中自行破境；归来后再亲自叩问天门。"
    ];
    if (summary.readyPlots > 0) notes.push("灵田里已有 " + summary.readyPlots + " 畦青元草成熟，正等你采收。");
    if (summary.travelReady) notes.push("云游的行囊已经归来，记得去「云游」页收取。");
    return notes;
  }
  function openOfflineModal(summary) {
    var away = fmtDuration(summary.appliedSeconds);
    var lede;
    if (summary.capped) {
      lede = "你离山 " + fmtDuration(summary.awaySeconds) + "，闭关上限内的 " + away + " 已自行运转；超出上限的光阴，便当作山中听风。";
    } else {
      lede = "你离山的 " + away + " 里，聚灵阵仍在缓缓运转。";
    }
    var body =
      '<svg class="offline-art icon" viewBox="0 0 120 60" aria-hidden="true"><use href="#icon-cloud-path"></use></svg>' +
      '<p class="modal-kicker">洞中无历日</p>' +
      '<h3 id="offlineTitle">闭关归来</h3>' +
      '<p class="offline-duration">' + away + '</p>' +
      '<p class="modal-lede">' + escapeHtml(lede) + '</p>' +
      '<div class="offline-rewards">' +
        '<div class="reward-tile"><span>灵气所得</span><strong>+' + fmtAmount(summary.qi) + '</strong></div>' +
        '<div class="reward-tile"><span>修为所悟</span><strong>+' + fmtAmount(summary.cultivation) + '</strong></div>' +
      '</div>' +
      '<ul class="offline-notes">' + offlineNotes(summary).map(function (n) { return "<li>" + escapeHtml(n) + "</li>"; }).join("") + '</ul>' +
      '<button class="primary-btn" type="button" data-action="close-modal" data-autofocus>收下所得</button>';
    openModal(modalShell("offline", "offlineTitle", "offline-modal", body), "offline");
  }
  function openBreakthroughModal(result) {
    var realm = result.realm;
    var final = !!result.final;
    var pill = result.pillUsed;
    var kicker = final ? "大道初成 · 此界圆满" : (pill ? "丹成道基 · 叩问天门" : "气满周天 · 叩问天门");
    var meta = final ? "已证 " + realm.name + " · 仍可静修吐纳" : (pill ? "已服 " + pill.name + " · 第 " + (realm.index + 1) + " 境" : "修为盈满 · 第 " + (realm.index + 1) + " 境");
    var body =
      '<div class="ceremony-aura" aria-hidden="true"></div>' +
      '<div class="ceremony-seal" aria-hidden="true"><span>' + (final ? "化" : "破") + '</span><span>' + (final ? "神" : "境") + '</span></div>' +
      '<p class="ceremony-eyebrow">' + escapeHtml(kicker) + '</p>' +
      '<h2 class="ceremony-title" id="ceremonyTitle">' + escapeHtml(realm.name) + '</h2>' +
      '<div class="ceremony-rule" aria-hidden="true"><span></span></div>' +
      '<p class="ceremony-quote">' + escapeHtml(realm.quote) + '</p>' +
      '<div class="ceremony-meta"><svg class="icon" aria-hidden="true"><use href="#icon-check"></use></svg>' + escapeHtml(meta) + '</div>' +
      (result.attrPoints ? '<div class="ceremony-reward">根骨所得 · 属性点 +' + result.attrPoints + '</div>' : '') +
      (result.newArts && result.newArts.length ? result.newArts.map(function (art) {
        return '<div class="ceremony-art">悟得' + escapeHtml(art.kind) + ' · 「' + escapeHtml(art.name) + '」</div>';
      }).join("") : "") +
      '<button class="primary-btn" type="button" data-action="close-modal" data-autofocus>' + (final ? "谨记此心" : "继续修行") + '</button>';
    var shell = modalShell("ceremony", "ceremonyTitle", "breakthrough-modal", body, { noClose: false });
    openModal(shell, "ceremony");
  }
  function openTravelModal(result) {
    var heading = result.isNew ? "行囊里多了一页山水" : "旧地重游，风物如故";
    var noteKicker = result.isNew ? ("新录见闻 · " + result.destinationName) : ("重温 · " + result.destinationName);
    var body =
      '<svg class="travel-modal-art icon" viewBox="0 0 160 70" aria-hidden="true"><use href="#icon-cloud-path"></use></svg>' +
      '<p class="modal-kicker">云游归来 · ' + escapeHtml(result.destinationName) + '</p>' +
      '<h3 id="rewardTitle">' + heading + '</h3>' +
      '<div class="reward-summary">' +
        '<span class="reward-pill">青元草 +' + fmtInt(result.herbs) + '</span>' +
        '<span class="reward-pill">灵气 +' + fmtAmount(result.qi) + '</span>' +
        '<span class="reward-pill">见闻 ' + result.discovered + ' / ' + result.totalNotes + '</span>' +
      '</div>' +
      '<div class="reward-note"><span>' + escapeHtml(noteKicker) + '</span><h4>' + escapeHtml(result.note.title) + '</h4><p>' + escapeHtml(result.note.text) + '</p></div>' +
      '<button class="primary-btn" type="button" data-action="close-modal" data-autofocus>收进行囊</button>';
    openModal(modalShell("travel-reward", "rewardTitle", "reward-modal", body), "travel-reward");
  }

  /* ---------- 页签 ---------- */
  function switchTab(name, focus) {
    // 兼容旧入口：功法旧页 -> 人物·功法；云游旧页 -> 历练·云游。
    if (name === "scrolls") { name = "character"; app.panelTab = "techniques"; }
    else if (name === "travel") { name = "adventure"; app.adventureMode = "travel"; }
    if (["practice", "character", "cave", "sect", "adventure"].indexOf(name) < 0) name = "practice";
    var previous = app.tab;
    if (name === "cave" && previous !== "cave") app.caveMode = "choose";
    app.tab = name;
    $all(".page").forEach(function (page) { page.hidden = page.getAttribute("data-page") !== name; });
    $all(".nav-btn").forEach(function (btn) {
      var active = btn.getAttribute("data-tab") === name;
      btn.classList.toggle("is-active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    var scroll = byId("mainScroll");
    if (scroll) scroll.scrollTop = 0;
    if (name === "character") buildCharacter();
    else if (name === "cave") buildCave();
    else if (name === "sect") buildSect();
    else if (name === "adventure") {
      buildAdventure();
      if (app.adventureMode === "travel") buildTravel();
    }
    if (qiFlow.ready) {
      if (name === "practice" && app.state.cultivating !== false) startQiFlow();
      else stopQiFlow();
    }
    updateLive(Date.now());
    if (focus) {
      var page = $('.page[data-page="' + name + '"]');
      if (page && scroll && !app.modalOpen) {
        try { scroll.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }
  }

  /* ---------- 动态结构 ---------- */
  function buildUpgrades() {
    var list = byId("upgradeList");
    if (!list) return;
    var banner = byId("techniqueSpeedBanner");
    if (banner) {
      var bd = Game.getCultivationBreakdown(app.state);
      banner.innerHTML =
        '<div class="speed-banner-main"><span>当前修炼速度</span><strong data-tech-speed>' + fmtSpeed(bd.total) + '</strong></div>' +
        '<div class="speed-banner-parts">初始 ×1.00 · 功法 ' + fmtBonusPct(bd.technique) + ' · 聚灵阵 ' + fmtBonusPct(bd.formation) +
          ' · 词条 ' + fmtBonusPct(bd.trait) + ' · 宝物 ' + fmtBonusPct(bd.treasure) + '</div>';
    }
    list.innerHTML = E.UPGRADE_KEYS.map(function (key) {
      var def = E.UPGRADES[key];
      return '<article class="scroll-card upgrade-card" data-upgrade-card="' + key + '">' +
        '<div class="scroll-head">' +
          '<span class="scroll-index" aria-hidden="true">' + def.indexLabel + '</span>' +
          '<div class="scroll-title-wrap">' +
            '<div class="scroll-title-row"><h3>' + escapeHtml(def.name) + '</h3><span class="level-chip" data-upgrade-level>尚未参悟</span></div>' +
            '<p class="scroll-flavor">' + escapeHtml(def.flavor) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="upgrade-action-row">' +
          '<p class="effect-line" data-upgrade-effect></p>' +
          '<button class="buy-btn" type="button" data-action="buy-upgrade" data-key="' + key + '"></button>' +
        '</div>' +
      '</article>';
    }).join("");
  }

  function lockedView(kind, iconId, title, copy, badgeOverride) {
    var badge = badgeOverride || (kind === "cave" ? "炼气二层开启" : "炼气三层开启");
    return '<div class="locked-view">' +
      '<div class="locked-art"><svg class="icon" aria-hidden="true"><use href="#' + iconId + '"></use></svg></div>' +
      '<span class="locked-badge"><svg class="icon" aria-hidden="true"><use href="#icon-lock"></use></svg>' + escapeHtml(badge) + '</span>' +
      '<h2>' + escapeHtml(title) + '</h2>' +
      '<p>' + escapeHtml(copy) + '</p>' +
      '<button class="ink-btn" type="button" data-action="switch-tab" data-tab="practice">回庐静修</button>' +
    '</div>';
  }

  function recipeHtml(id) {
    var def = E.PILL_RECIPES[id];
    return '<div class="recipe" data-recipe="' + id + '">' +
      '<div class="recipe-head">' +
        '<div class="recipe-name"><h4>' + escapeHtml(def.name) + '</h4><span class="count-tag" data-pill-count></span></div>' +
        '<span class="recipe-bonus" data-pill-bonus></span>' +
      '</div>' +
      '<p class="recipe-flavor">' + escapeHtml(def.flavor) + '</p>' +
      '<div class="recipe-foot">' +
        '<span class="recipe-cost" data-pill-cost></span>' +
        '<button class="buy-btn" type="button" data-action="craft-pill" data-id="' + id + '"></button>' +
      '</div>' +
    '</div>';
  }

  function formationCardHtml() {
    var s = app.state;
    var info = Game.getFormationStatus(s);
    var next = info.next;
    var nextHtml;
    if (!next) {
      nextHtml = '<div class="formation-done"><strong>九阶聚灵阵 · 圆满</strong><p>阵纹与山间四时相合，吐纳之间已分不清是你在引气，还是山在应你。修炼速度加成 +180%。</p></div>';
    } else {
      var needRealm = E.REALMS[next.selfRealm].name;
      nextHtml =
        '<div class="formation-next">' +
          '<p class="eyebrow">下一阶 · ' + escapeHtml(next.name) + '</p>' +
          '<div class="formation-next-row"><strong>修炼速度 ' + fmtBonusPct(info.bonus) + ' → ' + fmtBonusPct(info.bonus + next.bonus) + '</strong><span>' + fmtInt(s.stones) + ' 灵石</span></div>' +
          '<p class="formation-flavor">' + escapeHtml(next.flavor) + '</p>' +
        '</div>' +
        '<div class="formation-actions">' +
          '<button class="formation-btn" type="button" data-action="build-formation" data-method="self">' +
            '<span>自己布置</span><small>灵石 ' + fmtInt(next.ownCost) + ' · 需' + needRealm + '</small>' +
          '</button>' +
          '<button class="formation-btn is-hire" type="button" data-action="build-formation" data-method="hire">' +
            '<span>请阵师代布</span><small>灵石 ' + fmtInt(next.hireCost) + ' · 无境界门槛</small>' +
          '</button>' +
        '</div>' +
        '<p class="formation-tip">自己布置只需材料灵石，但要达到对应境界；请青岚宗阵师代布更贵，却不在意你的境界。两种方式布成即生效，不占修行时间。</p>';
    }
    return '<section class="card formation-card" id="formationCard" aria-labelledby="formationTitle" data-formation-level="' + info.level + '">' +
      '<div class="section-card-head">' +
        '<div><p class="eyebrow">洞府 · 阵法</p><h3 id="formationTitle">聚灵阵</h3></div>' +
        '<span class="soft-tag" data-formation-tag>' + (info.current ? escapeHtml(info.current.name) : "尚未布置") + '</span>' +
      '</div>' +
      '<div class="formation-status">' +
        '<span class="formation-seal" aria-hidden="true">阵</span>' +
        '<div class="formation-status-copy"><span>当前修炼速度加成</span><strong data-formation-bonus>' + fmtBonusPct(info.bonus) + '</strong><small>每阶 +20% · 共九阶</small></div>' +
        '<span class="formation-stones">灵石 <strong data-formation-stones>' + fmtInt(s.stones) + '</strong></span>' +
      '</div>' +
      '<p class="card-desc">聚灵阵专门增幅修炼速度，与功法、词条、宝物相加计入总修炼速度。布置需花灵石——可以自己丈量方位动手布置，也可以请阵师代劳。</p>' +
      nextHtml +
    '</section>';
  }

  function forgeEntryHtml(info) {
    var item = info.item;
    var label;
    var disabled = "";
    if (info.owned) { label = "已炼成"; disabled = " disabled"; }
    else if (!info.unlocked) { label = E.REALMS[info.unlockStage].name + "开启"; disabled = " disabled"; }
    else if (!info.enoughStones) { label = "灵石不足 · " + fmtInt(info.recipe.stones); disabled = " disabled"; }
    else if (!info.enoughHerbs) { label = "青元草不足 · " + fmtInt(info.recipe.herbs); disabled = " disabled"; }
    else { label = "开炉炼器"; }
    return '<div class="art-entry forge-entry' + (info.owned ? " is-owned" : "") + '" data-forge-card="' + info.id + '">' +
      '<span class="entry-glyph" aria-hidden="true">' + escapeHtml(item.glyph) + '</span>' +
      '<div class="entry-main">' +
        '<div class="entry-title"><strong>' + escapeHtml(item.name) + '</strong>' +
          '<span class="entry-tag">' + escapeHtml(E.TREASURE_SLOTS[item.slot] || "") + '</span>' +
          '<span class="entry-tag is-rarity">' + escapeHtml(item.rarity) + '</span></div>' +
        '<p class="entry-desc">' + escapeHtml(item.desc) + '</p>' +
        '<p class="entry-flavor">' + escapeHtml(item.flavor) + '</p>' +
        '<p class="forge-cost">' + (info.owned ? "已炼成 · 可在「人物」页装备" : "所需 · 灵石 " + fmtInt(info.recipe.stones) + " · 青元草 " + fmtInt(info.recipe.herbs)) + '</p>' +
      '</div>' +
      '<button class="entry-btn forge-btn" type="button" data-action="forge-artifact" data-recipe="' + info.id + '"' + disabled + '>' + escapeHtml(label) + '</button>' +
    '</div>';
  }

  function forgeCardHtml() {
    var s = app.state;
    var list = E.FORGE_RECIPES.map(function (recipe) {
      return forgeEntryHtml(Game.getForgeInfo(s, recipe.id));
    }).join("");
    return '<section class="card forge-card" id="forgeCard" aria-labelledby="forgeTitle">' +
      '<div class="section-card-head">' +
        '<div><p class="eyebrow">炼器 · 炉火</p><h3 id="forgeTitle">炼器炉</h3></div>' +
        '<span class="soft-tag" data-forge-wallet>灵石 ' + fmtInt(s.stones) + ' · 青元草 ' + fmtInt(s.herbs) + '</span>' +
      '</div>' +
      '<p class="card-desc">以灵石为骨、青元草为引，亲手炼成法器与宝物。每件只能炼成一次，成器后可在「人物」页装备。</p>' +
      '<div class="sect-shop-list forge-list">' + list + '</div>' +
      '<p class="alchemy-note">炼器会消耗材料并记入修士履历；器成后自动填入空余佩位，同类宝物不会强行替换。</p>' +
    '</section>';
  }

  function caveChoiceHtml() {
    return '<div class="cave-choice-grid">' +
      '<button class="cave-choice" type="button" data-action="cave-mode" data-mode="cultivation">' +
        '<span class="cave-choice-seal" aria-hidden="true">修</span>' +
        '<span class="cave-choice-copy"><small>静室 · 阵法 · 灵田</small><strong>修炼</strong><span>入静室调聚灵阵、照料灵田；若已停功，可回修行页继续打坐。</span></span>' +
        '<span class="cave-choice-go" aria-hidden="true">入静 ›</span>' +
      '</button>' +
      '<button class="cave-choice" type="button" data-action="cave-mode" data-mode="forge">' +
        '<span class="cave-choice-seal" aria-hidden="true">器</span>' +
        '<span class="cave-choice-copy"><small>炉火 · 法器 · 丹药</small><strong>炼器</strong><span>开炉打造法器宝物，亦可借丹炉炼丹；炉火不熄，器物自成。</span></span>' +
        '<span class="cave-choice-go" aria-hidden="true">开炉 ›</span>' +
      '</button>' +
    '</div>';
  }

  function buildCave() {
    var root = byId("caveContent");
    if (!root) return;
    var s = app.state;
    if (s.realm < 1) {
      root.innerHTML = lockedView("cave", "icon-bamboo-gate", "竹隐小庐，尚待君开",
        "破入炼气二层，可入洞府修炼阵法灵田，或开炉炼器炼丹。先回庐静修，待经脉渐通，松风自会引你入门。");
      return;
    }
    if (["choose", "cultivation", "forge"].indexOf(app.caveMode) < 0) app.caveMode = "choose";
    if (app.caveMode === "choose") {
      root.innerHTML =
        '<header class="page-heading">' +
          '<p class="eyebrow">竹隐小庐 · 洞府别院</p>' +
          '<h2>洞府</h2>' +
          '<p class="page-lede">入洞府前先择一处：去静室修炼，或到炉边炼器。两处皆可回来，不急。</p>' +
        '</header>' +
        caveChoiceHtml() +
        '<p class="page-footnote"><span aria-hidden="true">※</span>洞府中的布阵、种植、炼丹与炼器都算外事，会停下打坐；可回修行页继续修炼。</p>';
      return;
    }
    var g = Game.getGardenStats(s);
    var alchemyUnlocked = s.realm >= E.BREAKTHROUGH_UNLOCK_STAGE;
    var plots = "";
    for (var i = 0; i < E.PLOT_COUNT; i++) {
      plots += '<div class="plot" data-plot="' + i + '" data-stage="empty">' +
        '<div class="plot-art"><div class="plot-disc">' +
          '<svg class="sprout-icon icon" viewBox="0 0 64 64" aria-hidden="true">' +
            '<ellipse cx="32" cy="51" rx="23" ry="5.5" fill="currentColor" opacity=".14"/>' +
            '<path d="M9 51c7-3.4 15-3.8 23-1 8-2.8 16-2.4 23 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".38"/>' +
            '<g class="sprout-empty"><path d="M22 48c1-4 4-6 8-6M42 48c-1-4-4-6-8-6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".42"/><circle cx="32" cy="44" r="2" fill="currentColor" opacity=".36"/></g>' +
            '<g class="sprout-growing"><path d="M32 49V31" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M32 37c-8 .3-12-2.7-13.3-8.5 7-.5 11.3 2 13.3 8.5Z" fill="currentColor" opacity=".82"/><path d="M32 33c1-6.4 4.7-9.6 11.7-10.2.3 6.4-3 10.4-11.7 10.2Z" fill="currentColor" opacity=".62"/></g>' +
            '<g class="sprout-full"><path d="M32 50V24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M32 41c-10 .3-15-3.4-16.5-10.5 8.8-.6 14 2.6 16.5 10.5Z" fill="currentColor" opacity=".9"/><path d="M32 35c1.2-8 5.8-12 14.5-12.7.4 7.8-3.8 12.8-14.5 12.7Z" fill="currentColor" opacity=".72"/><path d="M32 29c-6.8-.3-10.6-3.4-11.3-9.4 6.3-.1 10 2.8 11.3 9.4Z" fill="currentColor" opacity=".52"/><path d="M32 24c.4-6.1 3.3-9.1 8.5-9.5.3 5.6-2.4 9-8.5 9.5Z" fill="currentColor" opacity=".6"/><circle cx="48" cy="23" r="1.7" fill="#fff4ce"/><circle cx="17" cy="31" r="1.3" fill="#fff4ce"/></g>' +
          '</svg>' +
        '</div></div>' +
        '<span class="plot-status" data-plot-status>空畦</span>' +
        '<span class="plot-time" data-plot-time>待播种</span>' +
      '</div>';
    }
    var alchemyBody;
    if (!alchemyUnlocked) {
      alchemyBody = '<div class="sub-locked">' +
        '<svg class="icon" aria-hidden="true"><use href="#icon-lock"></use></svg>' +
        '<div><strong>炉火未燃</strong>破入炼气三层，便可开炉炼制聚气丹与洗髓丹。先收灵草，静候炉火。</div>' +
      '</div>';
    } else {
      var bp = Game.getBreakPill(s);
      alchemyBody = E.PILL_KEYS.map(recipeHtml).join("");
      if (bp) {
        alchemyBody += '<div class="break-pill-card" data-break-pill="' + bp.key + '">' +
          '<div class="break-pill-head">' +
            '<span class="break-pill-seal" aria-hidden="true"><span>破</span><span>境</span></span>' +
            '<div><h4>' + escapeHtml(bp.name) + '</h4><p>' + escapeHtml(bp.flavor) + '</p></div>' +
          '</div>' +
          '<div class="recipe-foot">' +
            '<span class="recipe-cost" data-break-cost></span>' +
            '<button class="buy-btn" type="button" data-action="craft-break-pill" data-key="' + bp.key + '"></button>' +
          '</div>' +
        '</div>';
      }
      alchemyBody += '<p class="alchemy-note">丹成即服，药力永久留存；不设时限，不必追赶。破境丹炼成一枚便可，待修为盈满时再服。</p>';
    }
    var alchemyHtml =
      '<section class="card alchemy-card" aria-labelledby="alchemyTitle">' +
        '<div class="section-card-head">' +
          '<div><p class="eyebrow">丹炉 · 竹火</p><h3 id="alchemyTitle">竹火丹炉</h3></div>' +
          '<span class="soft-tag">' + (alchemyUnlocked ? "炉火常温" : "炼气三层开启") + '</span>' +
        '</div>' +
        '<p class="card-desc">以青元草入炉，借灵气成丹。</p>' +
        alchemyBody +
      '</section>';
    var isCultivation = app.caveMode === "cultivation";
    var header =
      '<header class="page-heading cave-subheading">' +
        '<button class="cave-back" type="button" data-action="cave-mode" data-mode="choose">‹ 洞府</button>' +
        '<p class="eyebrow">' + (isCultivation ? "洞府 · 修炼" : "洞府 · 炼器") + '</p>' +
        '<h2>' + (isCultivation ? "修炼" : "炼器") + '</h2>' +
        '<p class="page-lede">' + (isCultivation
          ? "静室、聚灵阵与灵田。阵法聚天地灵气，灵田养青元草；真正打坐入定在「修行」页。"
          : "开炉炼器，以灵石与青元草铸成法器宝物；炉火也用来炼丹。") + '</p>' +
      '</header>';
    if (isCultivation) {
      var active = s.cultivating !== false;
      var gardenHtml =
        '<div class="cave-summary"><span>庐中灵草</span><span>青元草 <strong data-herbs>0</strong> 株</span></div>' +
        '<section class="card garden-card" aria-labelledby="gardenTitle">' +
          '<div class="section-card-head">' +
            '<div><p class="eyebrow">灵田 · 三畦</p><h3 id="gardenTitle">春雨畦</h3></div>' +
            '<span class="soft-tag" data-garden-tag></span>' +
          '</div>' +
          '<p class="card-desc">青元草喜山雾，需静候 <span data-garden-grow></span> 息方能采收。离线时也照常生长。</p>' +
          '<div class="plots" role="group" aria-label="三畦灵田">' + plots + '</div>' +
          '<button class="primary-btn" id="tendBtn" type="button" data-action="tend-garden"></button>' +
          '<div class="garden-upgrade-row">' +
            '<div class="garden-upgrade-copy"><strong data-garden-up-level></strong><span data-garden-up-effect></span></div>' +
            '<button class="buy-btn" type="button" data-action="upgrade-garden"></button>' +
          '</div>' +
        '</section>';
      root.innerHTML = header +
        '<div class="card cave-cultivate-call">' +
          '<div><p class="eyebrow">静室</p><h3>' + (active ? "正在打坐 · 灵气自聚" : "已停功 · 回修行页继续修炼") + '</h3>' +
          '<p class="card-desc">' + (active
            ? "你正在打坐，每息灵气与修为自行运转。若去做外事，会停下修炼。"
            : "外事已停下打坐，灵息不再自行运转。回修行页手动继续修炼，或轻触吐纳珠。") + '</p></div>' +
          '<button class="primary-btn" type="button" data-action="resume-cultivation">' + (active ? "回修行页" : "回修行页继续修炼") + '</button>' +
        '</div>' +
        formationCardHtml() + gardenHtml;
    } else {
      root.innerHTML = header + forgeCardHtml() + alchemyHtml;
    }
  }

  function journeyHtml() {
    var s = app.state;
    var active = s.travel.active;
    if (!active) {
      return '<div class="journey-card journey-empty" id="journeyCard">' +
        '<div class="journey-empty-inner">' +
          '<svg class="journey-empty-icon icon" viewBox="0 0 160 70" aria-hidden="true"><use href="#icon-cloud-path"></use></svg>' +
          '<div><p class="eyebrow on-dark">庐中无事</p><h3>山水有约，缓步而行</h3><p>一次只访一处。行囊归来后，再择下一程。</p></div>' +
        '</div>' +
      '</div>';
    }
    var dest = null;
    for (var i = 0; i < E.TRAVELS.length; i++) if (E.TRAVELS[i].id === active.id) dest = E.TRAVELS[i];
    if (!dest) return "";
    return '<div class="journey-card" id="journeyCard" data-journey-id="' + dest.id + '">' +
      '<div class="journey-top">' +
        '<div><p class="eyebrow on-dark" data-journey-kicker>云游途中</p><h3 data-journey-name>' + escapeHtml(dest.name) + '</h3><p>' + escapeHtml(dest.verse) + '</p></div>' +
        '<svg class="journey-crane icon" viewBox="0 0 120 60" aria-hidden="true"><use href="#icon-crane"></use></svg>' +
      '</div>' +
      '<div class="journey-progress"><span class="journey-progress-fill" data-journey-progress></span></div>' +
      '<div class="journey-foot">' +
        '<span class="journey-status" data-journey-status></span>' +
        '<button class="journey-btn" type="button" data-action="claim-travel" data-journey-btn></button>' +
      '</div>' +
    '</div>';
  }

  function travelCardHtml(dest, index) {
    var roman = ["一", "二", "三", "四"][index] || String(index + 1);
    return '<article class="card travel-card" data-travel-card="' + dest.id + '">' +
      '<div class="travel-head">' +
        '<span class="travel-index" aria-hidden="true">' + roman + '</span>' +
        '<div class="travel-title">' +
          '<div class="travel-title-row"><h3>' + escapeHtml(dest.name) + '</h3><span class="travel-time-tag">约 ' + formatDurationShort(dest.durationSeconds) + '</span></div>' +
          '<p class="travel-verse">' + escapeHtml(dest.verse) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="travel-reward">' +
        '<p class="reward-copy"><span class="reward-herb">青元草 ×' + dest.herbs + '</span> · 灵气约 ' + Math.round(dest.qiSeconds / 60) + ' 分钟产出</p>' +
        '<span class="discovery-count" data-discovery-count></span>' +
      '</div>' +
      '<button class="buy-btn" type="button" data-action="start-travel" data-travel-id="' + dest.id + '" data-travel-button></button>' +
    '</article>';
  }

  function journalHtml() {
    var s = app.state;
    var entries = s.journal.slice(0, JOURNAL_VISIBLE);
    if (!entries.length) return '<p class="journal-empty">尚未落笔。</p>';
    var html = entries.map(function (entry) {
      var kicker = entry.kicker || "道途纪事";
      return '<article class="journal-item" data-type="' + escapeHtml(entry.type) + '">' +
        '<div class="journal-rail" aria-hidden="true"><span class="journal-dot"></span></div>' +
        '<div class="journal-body">' +
          '<div class="journal-meta"><span class="journal-kicker">' + escapeHtml(kicker) + '</span><time>' + escapeHtml(formatStamp(entry.at, s)) + '</time></div>' +
          '<h4>' + escapeHtml(entry.title) + '</h4>' +
          '<p>' + escapeHtml(entry.text) + '</p>' +
        '</div>' +
      '</article>';
    }).join("");
    if (s.journal.length > JOURNAL_VISIBLE) {
      html += '<p class="journal-more">只录最近二十则，旧事已随云去。</p>';
    }
    return html;
  }

  function buildTravel() {
    var root = byId("travelContent");
    if (!root) return;
    var s = app.state;
    if (s.realm < 2) {
      root.innerHTML = lockedView("travel", "icon-cloud-path", "山外青山，尚待启程",
        "破入炼气三层，可携一只行囊，漫游青岚山水。途中不争不战，只收几页见闻、几株灵草。");
      return;
    }
    root.innerHTML =
      journeyHtml() +
      '<div class="travel-section-title"><h3>择一处启程</h3><span>不争不战 · 随缘见闻</span></div>' +
      '<div class="travel-list">' + E.TRAVELS.map(travelCardHtml).join("") + '</div>' +
      '<div class="stat-grid" aria-label="修行小计">' +
        '<div class="stat-cell"><span>入山</span><strong data-stat="day"></strong></div>' +
        '<div class="stat-cell"><span>吐纳</span><strong data-stat="taps"></strong></div>' +
        '<div class="stat-cell"><span>云游</span><strong data-stat="trips"></strong></div>' +
        '<div class="stat-cell"><span>服丹</span><strong data-stat="pills"></strong></div>' +
      '</div>' +
      '<div class="travel-section-title"><h3>道途纪事</h3><span>近事二十则</span></div>' +
      '<div class="journal-list" id="journalList">' + journalHtml() + '</div>';
  }

  /* ---------- 历练：角色属性、山外除祟、宗门大比 ---------- */
  function fmtPct(value, digits) {
    return (value * 100).toFixed(digits === undefined ? 1 : digits).replace(/\.0+$/, "") + "%";
  }
  function fmtMult(value) {
    return String(Number(value.toFixed(2)));
  }
  function fmtSpeed(value) {
    return "×" + Number(value).toFixed(2);
  }
  function fmtBonusPct(value) {
    return "+" + Math.round(value * 100) + "%";
  }
  function pointsLabel(points) {
    return points > 0 ? "可分配 " + fmtInt(points) + " 点" : "暂无空闲点";
  }

  function characterCardHtml() {
    var s = app.state;
    var trait = Game.getTrait(s);
    var combat = Game.getCombatStats(s);
    var title = Game.getPlayerTitle(s);
    var tiles = E.ATTR_KEYS.map(function (key) {
      var def = E.ATTRS[key];
      return '<div class="attr-tile">' +
        '<span class="attr-glyph" aria-hidden="true">' + def.glyph + '</span>' +
        '<div class="attr-copy">' +
          '<small>' + def.name + '</small>' +
          '<strong data-adv-attr="' + key + '">' + combat.attrs[key] + '</strong>' +
          '<em>' + def.short + '</em>' +
        '</div>' +
        '<button class="attr-plus" type="button" data-action="allocate-attr" data-attr="' + key + '"' +
          ' aria-label="为' + def.name + '分配一点属性" title="' + escapeHtml(def.per) + '"' +
          (s.attrs.free > 0 ? "" : " disabled") + '>+</button>' +
      '</div>';
    }).join("");
    return '<section class="adventurer-card" aria-label="修士属性与战斗面板">' +
      '<div class="adventurer-head">' +
        '<div>' +
          '<p class="eyebrow">修士 · ' + escapeHtml(title) + '</p>' +
          '<h3>' + (trait ? escapeHtml(trait.name) : "本命未定") + '</h3>' +
          '<p class="adventurer-sub">' + (trait ? '本命词条 · ' + escapeHtml(trait.summary) : "尚未择定本命词条") + '</p>' +
        '</div>' +
        '<div class="adv-head-side">' +
          '<span class="points-chip' + (s.attrs.free > 0 ? " has-points" : "") + '" data-adv-points>' + pointsLabel(s.attrs.free) + '</span>' +
          '<button class="panel-link" type="button" data-action="switch-tab" data-tab="character">人物面板<span aria-hidden="true">›</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="attr-grid">' + tiles + '</div>' +
      '<div class="adventurer-foot">' +
        '<span class="combat-summary">气血 ' + combat.maxHp + ' · 攻击 ' + combat.attack + ' · 护体 ' + combat.defense +
          ' · 会心 ' + fmtPct(combat.critChance) + ' · 闪避 ' + fmtPct(combat.dodge) + '</span>' +
        '<span class="trait-chip">' + (trait ? '会心伤害 ×' + fmtMult(combat.critMult) : "词条未定") + '</span>' +
      '</div>' +
    '</section>';
  }

  function adventureSubnavHtml(s) {
    var stats = Game.getStats(s);
    var modes = [
      { id: "adventure", label: "山外地图", count: stats.mapsGifted + "/" + E.MAPS.length },
      { id: "travel", label: "云游", count: s.travel.active ? "行旅中" : stats.trips + " 程" }
    ];
    return '<div class="subnav" role="group" aria-label="历练与云游">' + modes.map(function (mode) {
      var active = app.adventureMode === mode.id;
      return '<button class="subnav-btn' + (active ? " is-active" : "") + '" type="button" data-action="adventure-mode" data-mode="' + mode.id + '" aria-pressed="' + (active ? "true" : "false") + '">' +
        '<span>' + mode.label + '</span><span class="subnav-count">' + mode.count + '</span>' +
      '</button>';
    }).join("") + '</div>';
  }

  function chapterRouteHtml(names, progress, active) {
    return names.map(function (name, index) {
      var reached = index < progress;
      var current = active && index === progress;
      var cls = reached ? " is-done" : (current ? " is-current" : "");
      return '<span class="route-node' + cls + '">' +
        '<span class="route-dot" aria-hidden="true">' + (reached ? "✓" : index + 1) + '</span>' +
        '<span class="route-name">' + escapeHtml(name) + '</span>' +
      '</span>';
    }).join("");
  }

  function chapterCardHtml(chapter) {
    var s = app.state;
    var status = Game.getMapStatus(s, chapter.id);
    var numeral = ["壹", "贰", "叁", "肆", "伍", "陆"][chapter.index] || String(chapter.index + 1);
    var cardClass = status.lockedReason ? "is-locked" : (status.gifted ? "is-gifted" : "is-current");
    var statusClass = status.gifted ? " is-done" : (status.lockedReason ? " is-locked" : "");
    var statusLabel = status.lockedReason ? "未启" : (status.gifted ? "已探" : "可往");
    var reward = chapter.reward;
    var rewardText = (status.gifted ? "初猎馈赠已得 · " : "初猎馈赠 · ") +
      (status.gifted ? "" : "<strong>") + "属性点 +" + reward.attrPoints + (status.gifted ? "" : "</strong>") +
      " · 灵石 +" + fmtInt(reward.stones || 0) + " · 灵气 +" + fmtInt(reward.qi) + " · 青元草 +" + fmtInt(reward.herbs);
    var locked = !!status.lockedReason;
    var lockText = locked ? E.REALMS[chapter.unlockStage].name + "开启" : "";
    var range = chapter.monsterLevelRange;
    var huntSub = locked ? lockText : "随机遇怪 · Lv." + range[0] + "–" + range[1];
    var monsterChips = chapter.monsters.map(function (enemy) {
      return '<span class="map-monster-chip"><span class="map-monster-dot" aria-hidden="true"></span>' +
        escapeHtml(enemy.name) + '<small>Lv.' + enemy.level + '</small></span>';
    }).join("");
    var disabledAttr = locked ? ' data-locked="true" disabled' : "";
    return '<article class="card chapter-card map-card ' + cardClass + '" data-chapter-card="' + chapter.id + '" data-map-level="' + chapter.level + '">' +
      '<div class="chapter-head">' +
        '<span class="chapter-seal" aria-hidden="true"><small>地图</small><span>' + numeral + '</span></span>' +
        '<div class="chapter-title-wrap">' +
          '<p class="eyebrow">' + escapeHtml(chapter.subtitle) + '</p>' +
          '<div class="chapter-title-row"><h3>' + escapeHtml(chapter.name) + '</h3><span class="chapter-status' + statusClass + '">' + statusLabel + '</span></div>' +
          '<p class="chapter-intro">' + escapeHtml(chapter.intro) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="map-facts">' +
        '<span class="map-fact is-level">地图等级 <strong>Lv.' + chapter.level + '</strong></span>' +
        '<span class="map-fact">妖兽等级 <strong>Lv.' + range[0] + '–' + range[1] + '</strong></span>' +
        '<span class="map-fact">出没 ' + chapter.monsters.length + ' 种 · 随机遇怪</span>' +
      '</div>' +
      '<div class="map-monster-list" aria-label="' + escapeHtml(chapter.name) + '出没的妖兽">' + monsterChips + '</div>' +
      '<div class="chapter-foot">' +
        '<span class="chapter-reward">' + rewardText + '</span>' +
        '<span class="chapter-progress-note">' + (locked ? lockText : (status.gifted ? "初猎馈赠已领" : "尚未初猎 · 首胜得馈赠")) + '</span>' +
      '</div>' +
      '<div class="location-actions" role="group" aria-label="在' + escapeHtml(chapter.name) + '历练">' +
        '<button class="loc-btn" type="button" data-action="train-location" data-chapter="' + chapter.id + '"' + disabledAttr + '>' +
          '<span>静修</span><small data-loc-cd="train">' + (locked ? "未启" : "凝神静修") + '</small>' +
        '</button>' +
        '<button class="loc-btn" type="button" data-action="seek-location" data-chapter="' + chapter.id + '"' + disabledAttr + '>' +
          '<span>寻宝</span><small data-loc-cd="seek">' + (locked ? "未启" : "搜奇探幽") + '</small>' +
        '</button>' +
        '<button class="loc-btn is-hunt" type="button" data-action="explore-adventure" data-chapter="' + chapter.id + '"' + (locked ? " disabled" : "") + '>' +
          '<span>猎杀妖兽</span><small data-loc-hunt-note>' + escapeHtml(huntSub) + '</small>' +
        '</button>' +
      '</div>' +
    '</article>';
  }

  function sectCardHtml(tier) {
    var s = app.state;
    var status = Game.getSectStatus(s, tier.id);
    var numeral = ["壹", "贰", "叁", "肆", "伍"][tier.index] || String(tier.index + 1);
    var cardClass = status.completed ? "is-complete" : (status.canChallenge ? "is-current" : "is-locked");
    var statusClass = status.completed ? " is-done" : (status.lockedReason ? " is-locked" : "");
    var statusLabel = status.completed ? "已夺魁" :
      (status.lockedReason === "previous" ? "先夺前魁" : (status.lockedReason === "realm" ? "未启" : (status.progress > 0 ? status.progress + " / " + status.total : "待启")));
    var reward = tier.reward;
    var rewardText = status.completed
      ? "已得 · 称号「" + escapeHtml(tier.title) + "」 · 灵气 +" + fmtInt(reward.qi) + " · 青元草 +" + fmtInt(reward.herbs)
      : "首夺魁 · <strong>属性点 +" + reward.attrPoints + "</strong> · 灵气 +" + fmtInt(reward.qi) + " · 青元草 +" + fmtInt(reward.herbs);
    var btnLabel;
    var canClick = status.canChallenge;
    if (status.completed) btnLabel = "已夺魁";
    else if (status.lockedReason === "realm") btnLabel = E.REALMS[tier.unlockStage].name + "开启";
    else if (status.lockedReason === "previous") btnLabel = "先夺前魁";
    else btnLabel = status.progress === 0 ? "登台切磋" : "再登擂台";
    return '<article class="card chapter-card ' + cardClass + '" data-sect-card="' + tier.id + '">' +
      '<div class="chapter-head">' +
        '<span class="chapter-seal" aria-hidden="true"><small>擂台</small><span>' + numeral + '</span></span>' +
        '<div class="chapter-title-wrap">' +
          '<p class="eyebrow">青岚宗 · 三场</p>' +
          '<div class="chapter-title-row"><h3>' + escapeHtml(tier.name) + '</h3><span class="chapter-status' + statusClass + '">' + statusLabel + '</span></div>' +
          '<p class="chapter-intro">' + escapeHtml(tier.intro) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="chapter-route" aria-label="擂台三场">' + chapterRouteHtml(tier.opponents.map(function (opponent) { return opponent.name; }), status.progress, !status.lockedReason) + '</div>' +
      '<div class="chapter-foot">' +
        '<span class="chapter-reward">' + rewardText + '</span>' +
        '<button class="chapter-btn" type="button"' +
          (canClick ? ' data-action="open-sect" data-tier="' + tier.id + '"' : " disabled") + '>' + btnLabel + '</button>' +
      '</div>' +
    '</article>';
  }

  function sectTabsHtml(activeTab) {
    var s = app.state;
    var activeTasks = 0;
    E.SECT_TASKS.forEach(function (task) {
      var t = s.sect.tasks[task.id];
      if (t && t.active) activeTasks++;
    });
    var tabs = [
      { id: "tasks", label: "任务榜", sub: "进行中 " + activeTasks },
      { id: "shop", label: "贡献阁", sub: "贡献 " + fmtInt(s.sect.contribution) },
      { id: "duels", label: "宗门大比", sub: s.sect.clears + " / " + E.SECT_TIERS.length }
    ];
    return '<div class="panel-tabs sect-tabs" role="tablist" aria-label="宗门事务">' + tabs.map(function (tab) {
      var active = tab.id === activeTab;
      return '<button class="panel-tab' + (active ? " is-active" : "") + '" type="button" role="tab" aria-selected="' + (active ? "true" : "false") +
        '" data-action="sect-tab" data-tab="' + tab.id + '"><span>' + tab.label + '</span><small>' + escapeHtml(tab.sub) + '</small></button>';
    }).join("") + '</div>';
  }

  function sectHeaderHtml() {
    var s = app.state;
    var rank = Game.getSectRank(s);
    var next = rank.next;
    var nextHtml;
    if (next) {
      var contribDone = rank.earnedContribution >= next.minContribution;
      var titlesDone = rank.titles >= next.minTitles;
      nextHtml = '<div class="sect-rank-next">' +
        '<div><span>下一品阶</span><strong>' + escapeHtml(next.name) + '</strong></div>' +
        '<div class="sect-rank-conds">' +
          '<span class="sect-cond' + (contribDone ? " is-done" : "") + '">累计贡献 ' + fmtInt(rank.earnedContribution) + ' / ' + fmtInt(next.minContribution) + '</span>' +
          '<span class="sect-cond' + (titlesDone ? " is-done" : "") + '">大比夺魁 ' + rank.titles + ' / ' + next.minTitles + '</span>' +
        '</div>' +
      '</div>';
    } else {
      nextHtml = '<div class="sect-rank-next is-top"><div><span>下一品阶</span><strong>已至弟子品阶之巅</strong></div><span class="sect-rank-desc">亲传弟子，宗门薪火今付于你。</span></div>';
    }
    return '<section class="card sect-rank-card" data-sect-rank="' + rank.id + '" aria-labelledby="sectRankTitle">' +
      '<div class="sect-rank-top">' +
        '<span class="sect-rank-seal" aria-hidden="true">' + escapeHtml(rank.name.slice(0, 1)) + '</span>' +
        '<div class="sect-rank-copy">' +
          '<p class="eyebrow">青岚宗 · 弟子品阶</p>' +
          '<h3 id="sectRankTitle">' + escapeHtml(rank.name) + '</h3>' +
          '<p class="sect-rank-desc">' + escapeHtml(rank.desc) + '</p>' +
        '</div>' +
        '<span class="sect-title-chip">' + escapeHtml(rank.title) + '</span>' +
      '</div>' +
      '<div class="sect-rank-stats">' +
        '<div><span>可用贡献</span><strong data-sect-contribution>' + fmtInt(rank.contribution) + '</strong></div>' +
        '<div><span>累计贡献</span><strong data-sect-earned>' + fmtInt(rank.earnedContribution) + '</strong></div>' +
        '<div><span>大比夺魁</span><strong data-sect-titles>' + rank.titles + ' / ' + E.SECT_TIERS.length + '</strong></div>' +
      '</div>' +
      nextHtml +
    '</section>';
  }

  function sectTasksHtml() {
    var s = app.state;
    var tasks = E.SECT_TASKS.map(function (task) {
      var t = s.sect.tasks[task.id] || { active: false, progress: 0 };
      var ready = t.active && t.progress >= task.target;
      var statusLabel = !t.active ? "未接取" : (ready ? "可交差" : "进行中 " + t.progress + " / " + task.target);
      var btnLabel = !t.active ? "接取" : (ready ? "交差 · +" + task.reward.contribution + " 贡献" : "进行中");
      var pct = Math.min(100, Math.round((t.progress / task.target) * 100));
      return '<article class="sect-task' + (t.active ? " is-active" : "") + (ready ? " is-ready" : "") + '" data-task-card="' + task.id + '">' +
        '<div class="sect-task-head">' +
          '<div class="sect-task-title"><span class="task-seal" aria-hidden="true">务</span><h4>' + escapeHtml(task.name) + '</h4></div>' +
          '<span class="sect-task-status">' + statusLabel + '</span>' +
        '</div>' +
        '<p class="sect-task-desc">' + escapeHtml(task.desc) + '</p>' +
        (t.active ? '<div class="task-progress" role="progressbar" aria-label="' + escapeHtml(task.name) + '进度" aria-valuemin="0" aria-valuemax="' + task.target + '" aria-valuenow="' + t.progress + '"><span style="width:' + pct + '%"></span></div>' : '') +
        '<div class="sect-task-foot">' +
          '<span class="sect-task-reward">酬劳 · 贡献 +' + task.reward.contribution + (task.reward.stones ? ' · 灵石 +' + task.reward.stones : '') + '</span>' +
          '<button class="task-btn' + (ready ? " is-ready" : "") + '" type="button" data-action="' + (t.active ? "claim-task" : "accept-task") +
            '" data-task="' + task.id + '"' + (t.active && !ready ? " disabled" : "") + '>' + btnLabel + '</button>' +
        '</div>' +
      '</article>';
    }).join("");
    return '<p class="panel-hint">在任务榜接取差事；完成对应历练或宗门大比后会自动记下进度。回宗交差，领取贡献点与灵石。五件任务可同时接取，不限时、不扣次数。</p>' +
      '<div class="sect-task-list">' + tasks + '</div>';
  }

  function sectShopHtml() {
    var s = app.state;
    var entries = E.TREASURES.filter(function (item) { return !!E.TREASURE_BY_CONTRIBUTION[item.id]; }).map(function (item) {
      var price = E.TREASURE_BY_CONTRIBUTION[item.id];
      var owned = s.treasures.owned.indexOf(item.id) >= 0;
      var can = !owned && s.sect.contribution >= price;
      var label = owned ? "已拥有" : (can ? "兑换 · " + price + " 贡献" : "贡献不足 · " + price);
      return '<div class="art-entry sect-shop-entry' + (owned ? " is-equipped" : "") + '" data-shop-item="' + item.id + '">' +
        '<span class="entry-glyph" aria-hidden="true">' + escapeHtml(item.glyph) + '</span>' +
        '<div class="entry-main">' +
          '<div class="entry-title"><strong>' + escapeHtml(item.name) + '</strong><span class="entry-tag is-rarity">' + price + ' 贡献</span><span class="entry-tag">' + E.TREASURE_SLOT_LABELS[item.slot] + '</span></div>' +
          '<p class="entry-desc">' + escapeHtml(item.desc) + '</p>' +
          '<p class="entry-flavor">' + escapeHtml(item.flavor) + '</p>' +
        '</div>' +
        '<button class="entry-btn" type="button" data-action="exchange-treasure" data-treasure="' + item.id + '"' + (can ? "" : " disabled") + '>' + label + '</button>' +
      '</div>';
    }).join("");
    return '<p class="panel-hint">以宗门贡献点换取贡献阁独有的五件宝物。可用贡献 <strong data-shop-contribution>' + fmtInt(s.sect.contribution) +
      '</strong> 点；贡献来自任务交差与大比夺胜，已换得的宝物不会重复出售。</p>' +
      '<div class="sect-shop-list">' + entries + '</div>';
  }

  function sectDuelHtml() {
    var s = app.state;
    if (s.realm < 2) {
      return lockedView("cave", "icon-cave", "宗门大比，尚待启程",
        "破入炼气三层，可登台与青岚宗同门切磋。五座擂台、点到为止；每胜一场记一笔贡献，首夺魁各得属性点、称号与宗门宝物。", "炼气三层开启");
    }
    var stats = Game.getStats(s);
    return '<div class="sect-list">' + E.SECT_TIERS.map(sectCardHtml).join("") + '</div>' +
      (stats.sectClears >= E.SECT_TIERS.length ? '<div class="finished-note"><strong>五擂留名</strong><p>长老令已入囊中，青岚宗藏经阁从此为你敞开。山高水长，仍可回庐静修。</p></div>' : "");
  }

  function buildAdventure() {
    var root = byId("adventureContent");
    if (!root) return;
    var s = app.state;
    var stats = Game.getStats(s);
    if (app.adventureMode === "travel") {
      root.innerHTML =
        '<header class="page-heading">' +
          '<p class="eyebrow">行旅 · 山水见闻</p>' +
          '<h2>云游</h2>' +
          '<p class="page-lede">行到水穷处，坐看云起时。一程只访一处，归来时自有清风满袖。</p>' +
        '</header>' +
        adventureSubnavHtml(s) +
        '<div id="travelContent"></div>';
      return;
    }
    var panel = s.realm < 1
        ? lockedView("cave", "icon-adventure", "山外有路，尚待出庐",
          "破入炼气二层，便可下山闯荡。山外六张地图按修为开启，各有自己的地图等级与妖兽等级范围；进入后可静修、寻宝或猎杀妖兽，每次猎杀随机遇见本图四种妖兽之一，可迎战也可退走。每张地图初次猎杀获胜可得初猎馈赠（属性点、术法、宝物与灵石）。", "炼气二层开启")
        : '<div class="map-list">' + E.MAPS.map(chapterCardHtml).join("") + '</div>' +
          (stats.mapsGifted >= E.MAPS.length ? '<div class="finished-note"><strong>六图皆探</strong><p>山外六张地图都已初猎，仍可随时回去静修、寻宝、狩猎妖兽，碰一碰山中机缘。</p></div>' : "");
    root.innerHTML =
      '<header class="page-heading">' +
        '<p class="eyebrow">山外山 · 择图而行</p>' +
        '<h2>山外地图</h2>' +
        '<p class="page-lede">山外六图，择地而往。地图等级决定出没妖兽的等级；可静修养气、寻宝积灵石，或猎杀妖兽碰一碰机缘。云游则在「云游」页签。</p>' +
      '</header>' +
      characterCardHtml() +
      adventureSubnavHtml(s) +
      panel +
      '<div class="stat-grid three" aria-label="历练小计">' +
        '<div class="stat-cell"><span>已探地图</span><strong>' + stats.mapsGifted + ' / ' + E.MAPS.length + '</strong></div>' +
        '<div class="stat-cell"><span>云游</span><strong>' + stats.trips + ' 程</strong></div>' +
        '<div class="stat-cell"><span>修炼速度</span><strong data-adv-speed>' + fmtSpeed(stats.cultivationSpeed) + '</strong></div>' +
      '</div>';
  }

  function buildSect() {
    var root = byId("sectContent");
    if (!root) return;
    if (["tasks", "shop", "duels"].indexOf(app.sectTab) < 0) app.sectTab = "tasks";
    var body = app.sectTab === "tasks" ? sectTasksHtml() : (app.sectTab === "shop" ? sectShopHtml() : sectDuelHtml());
    root.innerHTML =
      '<header class="page-heading">' +
        '<p class="eyebrow">青岚宗 · 山门</p>' +
        '<h2 id="sectTitle">宗门</h2>' +
        '<p class="page-lede">宗门是山门与归处：看弟子品阶、接差事、以贡献换宝物，或在五座擂台上与同门切磋。</p>' +
      '</header>' +
      sectHeaderHtml() +
      sectTabsHtml(app.sectTab) +
      '<div id="sectTabBody" role="tabpanel">' + body + '</div>';
  }

  function updateAdventureLive(now) {
    var s = app.state;
    var badge = byId("advBadge");
    if (badge) {
      var show = !!(s.traits.chosen && s.attrs.free > 0);
      badge.hidden = !show;
      if (show) setText(badge, fmtInt(s.attrs.free));
    }
    now = typeof now === "number" && isFinite(now) ? now : Date.now();
    var trainRemain = Math.max(0, (s.adventure.trainReadyAt || 0) - now);
    var seekRemain = Math.max(0, (s.adventure.seekReadyAt || 0) - now);
    $all('[data-action="train-location"]').forEach(function (btn) {
      if (btn.getAttribute("data-locked") === "true") return;
      var node = $('[data-loc-cd="train"]', btn);
      if (trainRemain > 0) {
        btn.disabled = true;
        btn.classList.add("is-cooling");
        setText(node, "调息 " + fmtClockMs(trainRemain));
      } else {
        btn.disabled = false;
        btn.classList.remove("is-cooling");
        setText(node, "凝神静修");
      }
    });
    $all('[data-action="seek-location"]').forEach(function (btn) {
      if (btn.getAttribute("data-locked") === "true") return;
      var node = $('[data-loc-cd="seek"]', btn);
      if (seekRemain > 0) {
        btn.disabled = true;
        btn.classList.add("is-cooling");
        setText(node, "气机未定 " + fmtClockMs(seekRemain));
      } else {
        btn.disabled = false;
        btn.classList.remove("is-cooling");
        setText(node, "搜奇探幽");
      }
    });
  }

  /* ---------- 开局择词条 ---------- */
  function safeOriginDraft() {
    var s = app.state;
    if (!app.originDraft) app.originDraft = { traitId: null, alloc: {} };
    var draft = app.originDraft;
    if (!draft.alloc || typeof draft.alloc !== "object") draft.alloc = {};
    if (draft.traitId && s.traits.offered.indexOf(draft.traitId) < 0) draft.traitId = null;
    var remaining = s.attrs.free;
    var total = 0;
    E.ATTR_KEYS.forEach(function (key) {
      var value = Math.floor(Number(draft.alloc[key] || 0));
      if (!isFinite(value) || value < 0) value = 0;
      total += value;
    });
    if (total > s.attrs.free) {
      remaining = s.attrs.free;
      E.ATTR_KEYS.forEach(function (key) {
        var value = Math.floor(Number(draft.alloc[key] || 0));
        if (!isFinite(value) || value < 0) value = 0;
        draft.alloc[key] = Math.min(value, remaining);
        remaining -= draft.alloc[key];
      });
    } else {
      E.ATTR_KEYS.forEach(function (key) { draft.alloc[key] = Math.floor(Number(draft.alloc[key] || 0)); });
      remaining = s.attrs.free - total;
    }
    return { draft: draft, remaining: remaining };
  }

  function originTraitCardHtml(trait, selected, first) {
    return '<button class="trait-card' + (selected ? " is-selected" : "") + '" type="button" data-action="choose-origin-trait" data-trait="' + trait.id + '" aria-pressed="' + (selected ? "true" : "false") + '"' +
        (first && !selected ? " data-autofocus" : "") + '>' +
      '<span class="trait-glyph" aria-hidden="true">' + trait.glyph + '</span>' +
      '<span class="trait-copy">' +
        '<span class="trait-name-row"><strong>' + escapeHtml(trait.name) + '</strong><em>' + escapeHtml(trait.summary) + '</em></span>' +
        '<span class="trait-desc">' + escapeHtml(trait.desc) + '</span>' +
        '<span class="trait-flavor">' + escapeHtml(trait.flavor) + '</span>' +
      '</span>' +
      '<span class="trait-pick" aria-hidden="true">✓</span>' +
    '</button>';
  }

  function originAttrRowHtml(key, allocations, remaining) {
    var def = E.ATTRS[key];
    var value = allocations[key] || 0;
    return '<div class="origin-attr-row">' +
      '<span class="origin-attr-glyph" aria-hidden="true">' + def.glyph + '</span>' +
      '<div class="origin-attr-copy"><strong>' + def.name + '</strong><span>' + escapeHtml(def.per) + '</span></div>' +
      '<div class="origin-stepper">' +
        '<button type="button" data-action="origin-attr" data-attr="' + key + '" data-delta="-1" aria-label="从' + def.name + '移回一点"' + (value <= 0 ? " disabled" : "") + '>−</button>' +
        '<strong data-origin-attr-value="' + key + '">' + value + '</strong>' +
        '<button type="button" data-action="origin-attr" data-attr="' + key + '" data-delta="1" aria-label="为' + def.name + '分配一点"' + (remaining <= 0 ? " disabled" : "") + '>＋</button>' +
      '</div>' +
    '</div>';
  }

  function openOriginModal(resetDraft, focusAttr, focusDelta) {
    var s = app.state;
    if (s.traits.chosen) { app.originDraft = null; return; }
    if (resetDraft) app.originDraft = { traitId: null, alloc: {} };
    var safe = safeOriginDraft();
    var draft = safe.draft;
    var remaining = safe.remaining;
    var selected = draft.traitId ? E.TRAIT_BY_ID[draft.traitId] : null;
    var hasSelection = !!selected;
    var firstUnselected = false;
    var cards = s.traits.offered.map(function (id) {
      var isSelected = draft.traitId === id;
      var isFirst = !firstUnselected && !hasSelection;
      if (isFirst) firstUnselected = true;
      return originTraitCardHtml(E.TRAIT_BY_ID[id], isSelected, isFirst);
    }).join("");
    var rows = E.ATTR_KEYS.map(function (key) { return originAttrRowHtml(key, draft.alloc, remaining); }).join("");
    var body =
      '<p class="modal-kicker">初入山门 · 本命缘法</p>' +
      '<h2 id="originTitle">择一词条，定此世根骨</h2>' +
      '<p class="modal-lede">六道缘法，只取其一。词条一经择定便伴你走到天门之前；初始五点根骨，可在此分派，也可留待日后在「历练」页再加。</p>' +
      '<div class="origin-traits" role="group" aria-label="本命词条三选一">' + cards + '</div>' +
      '<div class="origin-alloc">' +
        '<div class="origin-alloc-head">' +
          '<div><p class="eyebrow">初始根骨 · 自由属性点</p><h3>五点根骨，随你分派</h3></div>' +
          '<div class="origin-remaining"><strong data-origin-remaining>' + remaining + '</strong><span>点未分配</span></div>' +
        '</div>' +
        '<p class="origin-alloc-hint">体魄主气血与护体，灵性主攻击，神识主会心，身法主闪避。现在不分配也没关系，加点不消耗灵气与修为。</p>' +
        '<div class="origin-attr-list">' + rows + '</div>' +
      '</div>' +
      '<div class="origin-actions">' +
        '<span class="origin-selected" data-origin-selected>' + (selected ? '已择「' + escapeHtml(selected.name) + '」 · ' + escapeHtml(selected.summary) : '三选一；词条一经选定不可更改') + '</span>' +
        '<button class="primary-btn" type="button" data-action="confirm-origin"' + (hasSelection ? "" : " disabled") + '>' + (hasSelection ? "以此因缘入山" : "先择一词条") + '</button>' +
      '</div>';
    openModal(modalShell("origin", "originTitle", "origin-modal", body, { noClose: true }), "origin");
    window.setTimeout(function () {
      var target = null;
      if (focusAttr) {
        var dir = focusDelta > 0 ? 1 : -1;
        target = $('#modalRoot [data-action="origin-attr"][data-attr="' + focusAttr + '"][data-delta="' + dir + '"]');
        if (!target || target.disabled) target = $('#modalRoot [data-action="origin-attr"][data-attr="' + focusAttr + '"][data-delta="' + (-dir) + '"]');
      }
      if (!target || target.disabled) {
        target = $('#modalRoot .trait-card[aria-pressed="true"]') || $('#modalRoot .trait-card[data-autofocus]') || $('#modalRoot .origin-actions .primary-btn:not(:disabled)') || modalFocusable()[0];
      }
      if (target && !target.disabled) {
        try { target.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }, 75);
  }

  function chooseOriginTrait(button) {
    if (!app.originDraft) app.originDraft = { traitId: null, alloc: {} };
    var id = button.getAttribute("data-trait");
    if (!E.TRAIT_BY_ID[id]) return;
    app.originDraft.traitId = id;
    Sound.tap();
    vibrate(8);
    openOriginModal(false);
  }

  function adjustOriginAttr(button) {
    var s = app.state;
    var attr = button.getAttribute("data-attr");
    var delta = Number(button.getAttribute("data-delta"));
    if (!E.ATTRS[attr] || (delta !== 1 && delta !== -1)) return;
    var safe = safeOriginDraft();
    var draft = safe.draft;
    if (delta > 0 && safe.remaining <= 0) return;
    if (delta < 0 && (draft.alloc[attr] || 0) <= 0) return;
    draft.alloc[attr] = (draft.alloc[attr] || 0) + delta;
    Sound.tap();
    vibrate(5);
    openOriginModal(false, attr, delta);
  }

  function doConfirmOrigin() {
    var safe = safeOriginDraft();
    var draft = safe.draft;
    if (!draft.traitId) {
      toast("先在三道缘法中择其一");
      return;
    }
    var now = Date.now();
    var res = Game.confirmOrigin(app.state, draft.traitId, draft.alloc, now);
    if (!res.ok) {
      toast(res.reason === "points" ? "初始属性点不足" : "请重新选择词条与属性");
      openOriginModal(true);
      return;
    }
    app.originDraft = null;
    app.dirty = true;
    Sound.battleWin();
    vibrate(24);
    writeSave();
    closeModal();
    renderAll();
    updateLive(now);
    announce("本命词条已定：" + res.trait.name + "。" + res.trait.desc);
    toast("本命已定 · " + res.trait.name + (res.remaining > 0 ? " · 尚余 " + res.remaining + " 点可分配" : ""));
  }

  function doAllocateAttr(button) {
    var attr = button.getAttribute("data-attr");
    var now = Date.now();
    var res = Game.allocateAttr(app.state, attr, 1);
    if (!res.ok) {
      if (res.reason === "points") toast("属性点已用尽，待破境或历练再得");
      else if (res.reason === "origin") openOriginModal(true);
      return;
    }
    Sound.tap();
    vibrate(7);
    app.dirty = true;
    renderAll();
    updateLive(now);
    announce(E.ATTRS[attr].name + " +1，当前 " + res.value + "；尚余 " + res.remaining + " 点。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  /* ---------- 个人面板：根骨、术法与宝物 ---------- */
  function panelFreeChip(points) {
    return '<span class="panel-free' + (points > 0 ? "" : " is-zero") + '" data-panel-free>' + pointsLabel(points) + '</span>';
  }

  function panelTabsHtml(activeTab) {
    var s = app.state;
    var tabs = [
      { id: "overview", label: "根骨", sub: "属性 · 战绩" },
      { id: "techniques", label: "功法", sub: "四卷 · 速度" },
      { id: "arts", label: "术法", sub: s.arts.equipped.length + " / " + E.ART_SLOTS + " 运转" },
      { id: "treasures", label: "宝物", sub: s.treasures.owned.length + " / " + E.TREASURES.length + " 已得" }
    ];
    return '<div class="panel-tabs character-tabs" role="tablist" aria-label="人物栏目">' + tabs.map(function (tab) {
      var active = tab.id === activeTab;
      return '<button class="panel-tab' + (active ? " is-active" : "") + '" type="button" role="tab" aria-selected="' + (active ? "true" : "false") +
        '" aria-controls="panelBody" data-action="panel-tab" data-tab="' + tab.id + '"' + (active ? " data-autofocus" : "") + '>' +
        '<span>' + tab.label + '</span><small>' + escapeHtml(tab.sub) + '</small></button>';
    }).join("") + '</div>';
  }

  function panelAttrTileHtml(combat, key) {
    var s = app.state;
    var def = E.ATTRS[key];
    return '<div class="panel-attr">' +
      '<span class="attr-glyph" aria-hidden="true">' + def.glyph + '</span>' +
      '<div class="panel-attr-copy">' +
        '<small>' + def.name + '</small>' +
        '<strong data-profile-attr="' + key + '">' + combat.attrs[key] + '</strong>' +
        '<em>' + def.short + '</em>' +
      '</div>' +
      '<button class="attr-plus" type="button" data-action="allocate-attr" data-attr="' + key + '"' +
        ' aria-label="为' + def.name + '分配一点属性" title="' + escapeHtml(def.per) + '"' + (s.attrs.free > 0 ? "" : " disabled") + '>+</button>' +
    '</div>';
  }

  function panelOverviewHtml() {
    var s = app.state;
    var combat = Game.getCombatStats(s);
    var stats = Game.getStats(s);
    var bd = Game.getCultivationBreakdown(s);
    var attrHtml = E.ATTR_KEYS.map(function (key) { return panelAttrTileHtml(combat, key); }).join("");
    var statItems = [
      ["气血上限", fmtInt(combat.maxHp)],
      ["攻击", fmtInt(combat.attack)],
      ["护体", fmtInt(combat.defense)],
      ["会心", fmtPct(combat.critChance)],
      ["会心伤害", "×" + fmtMult(combat.critMult)],
      ["闪避", fmtPct(combat.dodge)],
      ["术法威力", "+" + Math.round(combat.spellPct * 100) + "%"],
      ["每回合回复", fmtPct(combat.regenPct)]
    ];
    var records = [
      ["入山", fmtInt(stats.day) + " 日"],
      ["吐纳", fmtInt(stats.taps) + " 次"],
      ["已探地图", stats.mapsGifted + " / " + E.MAPS.length],
      ["宗门夺魁", stats.sectClears + " / " + E.SECT_TIERS.length],
      ["宗门品阶", stats.sectRank],
      ["累计贡献", fmtInt(stats.earnedContribution)],
      ["灵石", fmtInt(stats.stones)],
      ["机缘", fmtInt(stats.fortunes)],
      ["斗法胜场", fmtInt(stats.adventureWins + stats.sectWins)],
      ["遁走次数", fmtInt(stats.flees)],
      ["已学术法", stats.artsLearned + " / " + E.ARTS.length],
      ["已得宝物", stats.treasuresOwned + " / " + E.TREASURES.length]
    ];
    return '<div class="panel-section">' +
        '<div class="panel-section-title">根骨分配' + panelFreeChip(s.attrs.free) + '</div>' +
        '<div class="panel-attr-grid">' + attrHtml + '</div>' +
      '</div>' +
      '<div class="panel-section">' +
        '<div class="panel-section-title">修炼速度 <span>初始 ×1.00 + 功法 + 聚灵阵 + 词条/宝物</span></div>' +
        '<div class="speed-breakdown" data-profile-speed>' +
          '<div class="speed-total"><span>当前修炼速度</span><strong>' + fmtSpeed(bd.total) + '</strong></div>' +
          '<div class="speed-parts">' +
            '<span>初始 ×1.00</span><span>功法 ' + fmtBonusPct(bd.technique) + '</span>' +
            '<span>聚灵阵 ' + (bd.formationLevel ? bd.formationLevel + "阶 " : "") + fmtBonusPct(bd.formation) + '</span>' +
            '<span>词条 ' + fmtBonusPct(bd.trait) + '</span><span>宝物 ' + fmtBonusPct(bd.treasure) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="tech-effect-list">' + E.UPGRADE_KEYS.map(function (key) {
          var def = E.UPGRADES[key];
          var level = s.upgrades[key] || 0;
          return '<div class="tech-effect"><strong>' + escapeHtml(def.name) + '</strong>第 ' + level + ' 重 · <b>' +
            fmtBonusPct(level * def.speedPerLevel) + '</b> 修炼速度</div>';
        }).join("") + '</div>' +
      '</div>' +
      '<div class="panel-section">' +
        '<div class="panel-section-title">斗法面板 <span>已计词条、术法与宝物</span></div>' +
        '<div class="panel-stats-grid" data-profile-stats>' + statItems.map(function (item) {
          return '<div class="panel-stat"><span>' + item[0] + '</span><strong>' + item[1] + '</strong></div>';
        }).join("") + '</div>' +
      '</div>' +
      '<div class="panel-section">' +
        '<div class="panel-section-title">修士履历 <span>山间岁月，皆有数</span></div>' +
        '<div class="panel-records" data-profile-records>' + records.map(function (item) {
          return '<div class="panel-record"><span>' + item[0] + '</span><strong>' + item[1] + '</strong></div>';
        }).join("") + '</div>' +
      '</div>';
  }

  function panelArtsHtml() {
    var s = app.state;
    var slots = "";
    for (var i = 0; i < E.ART_SLOTS; i++) {
      var art = E.ART_BY_ID[s.arts.equipped[i]];
      slots += '<div class="equip-slot' + (art ? " is-filled" : " is-empty") + '"><span>术法栏 ' + (i + 1) + '</span><strong>' +
        (art ? escapeHtml(art.name) : "虚位以待") + '</strong></div>';
    }
    var entries = E.ARTS.map(function (art) {
      var learned = s.arts.learned.indexOf(art.id) >= 0;
      var equipped = s.arts.equipped.indexOf(art.id) >= 0;
      var label = !learned ? "未悟得" : (equipped ? "收功" : "运转");
      return '<div class="art-entry' + (equipped ? " is-equipped" : "") + (learned ? "" : " is-locked") + '" data-art-entry="' + art.id + '">' +
        '<span class="entry-glyph" aria-hidden="true">' + escapeHtml(art.glyph) + '</span>' +
        '<div class="entry-main">' +
          '<div class="entry-title"><strong>' + escapeHtml(art.name) + '</strong><span class="entry-tag is-kind">' + escapeHtml(art.kind) + '</span></div>' +
          '<p class="entry-desc">' + escapeHtml(art.desc) + '</p>' +
          (learned ? '<p class="entry-flavor">' + escapeHtml(art.flavor) + '</p>' : '<p class="entry-flavor">习得方式：' + escapeHtml(art.sourceLabel) + '</p>') +
        '</div>' +
        '<button class="entry-btn' + (equipped ? " is-remove" : "") + '" type="button" data-action="toggle-art" data-art="' + art.id + '"' + (learned ? "" : " disabled") + '>' + label + '</button>' +
      '</div>';
    }).join("");
    return '<p class="panel-hint">术法按回合自动运转，不耗灵气；至多同时运转 ' + E.ART_SLOTS + ' 门，可在此收功或更换。已悟得 ' +
      s.arts.learned.length + ' / ' + E.ARTS.length + ' 门：每张地图的初猎馈赠、以及炼气二层的第一次破境，都会留下一门术法。</p>' +
      '<div class="equip-slots">' + slots + '</div>' + entries;
  }

  function panelTreasuresHtml() {
    var s = app.state;
    var slots = E.TREASURE_SLOT_KEYS.map(function (slot) {
      var item = E.TREASURE_BY_ID[s.treasures.equipped[slot]];
      return '<div class="equip-slot' + (item ? " is-filled" : " is-empty") + '"><span>' + E.TREASURE_SLOTS[slot] + '</span><strong>' +
        (item ? escapeHtml(item.name) : "虚位以待") + '</strong></div>';
    }).join("");
    var entries = E.TREASURES.filter(function (item) { return s.treasures.owned.indexOf(item.id) >= 0; }).map(function (item) {
      var equipped = s.treasures.equipped[item.slot] === item.id;
      return '<div class="treasure-entry' + (equipped ? " is-equipped" : "") + '" data-treasure-entry="' + item.id + '">' +
        '<span class="entry-glyph" aria-hidden="true">' + escapeHtml(item.glyph) + '</span>' +
        '<div class="entry-main">' +
          '<div class="entry-title"><strong>' + escapeHtml(item.name) + '</strong><span class="entry-tag is-rarity">' + escapeHtml(item.rarity) + '</span><span class="entry-tag">' + E.TREASURE_SLOT_LABELS[item.slot] + '</span></div>' +
          '<p class="entry-desc">' + escapeHtml(item.desc) + '</p>' +
          '<p class="entry-flavor">' + escapeHtml(item.flavor) + '</p>' +
        '</div>' +
        '<button class="entry-btn' + (equipped ? " is-remove" : "") + '" type="button" data-action="toggle-treasure" data-treasure="' + item.id + '">' + (equipped ? "卸下" : "装备") + '</button>' +
      '</div>';
    }).join("");
    return '<p class="panel-hint">地图初猎馈赠、宗门夺魁、贡献阁兑换，或寻宝、遇怪时的偶得，都会留下宝物。已得 ' + s.treasures.owned.length + ' / ' + E.TREASURES.length +
      ' 件；每一类可佩一件，同类更换即自动替换，无需花费。</p>' +
      '<div class="equip-slots three">' + slots + '</div>' +
      (entries || '<div class="panel-empty">尚未寻得宝物。去山外地图初猎、参加宗门大比，寻常遇怪时也可能掉落——不妨先去「历练」走一遭。</div>');
  }

  function characterTabBodyHtml(tab) {
    if (tab === "techniques") {
      return '<div class="speed-banner" id="techniqueSpeedBanner"></div>' +
        '<div class="scroll-list" id="upgradeList"></div>' +
        '<p class="page-footnote"><span aria-hidden="true">※</span>修炼速度按「初始 1 + 功法 + 聚灵阵 + 词条/宝物」相加计算；参悟功法只耗灵气，不耗修为。</p>';
    }
    if (tab === "arts") return panelArtsHtml();
    if (tab === "treasures") return panelTreasuresHtml();
    return panelOverviewHtml();
  }

  function buildCharacter() {
    var root = byId("characterContent");
    if (!root || !app.state) return;
    var s = app.state;
    if (["overview", "techniques", "arts", "treasures"].indexOf(app.panelTab) < 0) app.panelTab = "overview";
    var tab = app.panelTab;
    var trait = Game.getTrait(s);
    var title = Game.getPlayerTitle(s);
    var rank = Game.getSectRank(s);
    root.innerHTML =
      '<header class="page-heading">' +
        '<p class="eyebrow">人物 · 修士档案</p>' +
        '<h2 id="characterTitle">人物</h2>' +
        '<p class="page-lede">根骨、功法、术法与宝物都归在这一页。分配属性、参悟功法、运转术法、更换宝物均即时生效。</p>' +
      '</header>' +
      '<section class="card character-card" aria-label="人物面板">' +
        '<div class="profile-head">' +
          '<span class="profile-seal" aria-hidden="true">' + escapeHtml(trait ? trait.glyph : "修") + '</span>' +
          '<div class="profile-id">' +
            '<p class="eyebrow">个人面板 · 修士档案</p>' +
            '<h3 id="profileTitle">' + escapeHtml(title) + '</h3>' +
            '<p class="profile-sub">' + escapeHtml(E.REALMS[s.realm].name) + ' · 本命词条「' + escapeHtml(trait ? trait.name : "未定") + '」 · 宗门' + escapeHtml(rank.name) + '</p>' +
          '</div>' +
        '</div>' +
        panelTabsHtml(tab) +
        '<div class="panel-body character-panel" id="panelBody" role="tabpanel" aria-label="' + escapeHtml(tab) + '">' +
          characterTabBodyHtml(tab) +
        '</div>' +
      '</section>';
    if (tab === "techniques") buildUpgrades();
  }

  function setPanelTab(tab) {
    if (["overview", "techniques", "arts", "treasures"].indexOf(tab) < 0) return;
    app.panelTab = tab;
    Sound.tap();
    buildCharacter();
    updateLive(Date.now());
    var target = $('[data-action="panel-tab"][data-tab="' + tab + '"]');
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  function doToggleArt(button) {
    var id = button.getAttribute("data-art");
    var now = Date.now();
    var res = Game.toggleArt(app.state, id);
    if (!res.ok) {
      if (res.reason === "full") toast("术法栏已满，先收功一门再运转");
      else if (res.reason === "locked") toast("尚未悟得此术法");
      return;
    }
    app.dirty = true;
    Sound.tap();
    vibrate(7);
    renderAll();
    updateLive(now);
    toast((res.equipped ? "运转" : "收功") + " · " + res.name);
    announce("术法「" + res.name + "」" + (res.equipped ? "已运转" : "已收功") + "，当前运转 " + res.equippedCount + " 门。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doToggleTreasure(button) {
    var id = button.getAttribute("data-treasure");
    var now = Date.now();
    var res = Game.toggleTreasure(app.state, id);
    if (!res.ok) {
      if (res.reason === "locked") toast("尚未寻得此宝物");
      return;
    }
    app.dirty = true;
    Sound.tap();
    vibrate(7);
    renderAll();
    updateLive(now);
    toast((res.equipped ? "已装备" : "已卸下") + " · " + res.name);
    announce("宝物「" + res.name + "」" + (res.equipped ? "已装备" : "已卸下") + "。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  /* ---------- 战斗：战前、结算与实录 ---------- */
  function artsChipsHtml(arts) {
    if (!arts || !arts.length) return '<div class="duel-arts is-empty">尚未运转术法 · 可在个人面板中装配</div>';
    return '<div class="duel-arts"><span>运转术法</span>' + arts.map(function (art) {
      return '<span class="art-chip">' + escapeHtml(art.name) + '</span>';
    }).join("") + '</div>';
  }

  function duelPreviewHtml(info) {
    var s = app.state;
    var p = info.player;
    var enemy = info.enemy;
    var trait = Game.getTrait(s);
    return '<div class="duel-preview">' +
      '<div class="duel-side">' +
        '<span>你 · ' + escapeHtml(trait ? trait.name : "未择词条") + '</span>' +
        '<strong>' + escapeHtml(Game.getPlayerTitle(s)) + '</strong>' +
        '<dl><dt>气血</dt><dd>' + p.maxHp + '</dd><dt>攻击</dt><dd>' + p.attack + '</dd><dt>护体</dt><dd>' + p.defense + '</dd>' +
        '<dt>会心</dt><dd>' + fmtPct(p.critChance) + '</dd><dt>闪避</dt><dd>' + fmtPct(p.dodge) + '</dd></dl>' +
      '</div>' +
      '<div class="duel-vs" aria-hidden="true">对</div>' +
      '<div class="duel-side is-enemy">' +
        '<span>对手</span><strong>' + escapeHtml(enemy.name) + '</strong>' +
        '<dl><dt>气血</dt><dd>' + enemy.hp + '</dd><dt>攻击</dt><dd>' + enemy.attack + '</dd><dt>护体</dt><dd>' + enemy.defense + '</dd>' +
        '<dt>会心</dt><dd>—</dd><dt>闪避</dt><dd>' + fmtPct(enemy.dodge) + '</dd></dl>' +
      '</div>' +
    '</div>';
  }

  function battleIntroBody(info, mode, id) {
    var isAdventure = mode === "adventure";
    var kicker = isAdventure
      ? info.map.subtitle + " · 地图 Lv." + info.map.level + " · 妖兽 Lv." + info.enemy.level
      : "宗门大比 · " + info.tier.name + " · 第 " + (info.index + 1) + " / " + info.total + " 场";
    var actions;
    if (isAdventure) {
      actions = '<p class="encounter-tip">可迎战，也可敛息退走。逃跑不扣资源、不记胜场；此图妖兽按地图等级随机出现，属性不变时同一只妖兽的结局不会改变。</p>' +
        '<div class="encounter-actions">' +
          '<button class="primary-btn" type="button" data-action="fight-adventure" data-chapter="' + info.map.id +
            '" data-encounter="' + escapeHtml(info.encounter.name) + '" data-autofocus>攻击</button>' +
          '<button class="ghost-btn" type="button" data-action="flee-adventure" data-chapter="' + info.map.id + '">逃跑</button>' +
        '</div>';
    } else {
      actions = '<button class="primary-btn" type="button" data-action="start-sect" data-tier="' + id + '" data-autofocus>迎战</button>';
    }
    return '<p class="modal-kicker">' + escapeHtml(kicker) + '</p>' +
      '<h3 class="battle-title" id="battleIntroTitle">' + escapeHtml(info.enemy.name) + '</h3>' +
      '<p class="battle-enemy-title">' + escapeHtml(info.enemy.title) + '</p>' +
      '<p class="battle-story">' + escapeHtml(info.encounter.story) + '</p>' +
      duelPreviewHtml(info) +
      artsChipsHtml(info.arts) +
      actions;
  }

  function openEncounterModal(info) {
    var member = modalShell("battle-intro", "battleIntroTitle", "battle-modal", battleIntroBody(info, "adventure", info.mapId));
    openModal(member, "battle-intro");
  }

  function doExploreAdventure(chapterId) {
    if (app.modalOpen) return;
    var now = Date.now();
    var info = Game.exploreAdventure(app.state, chapterId, now);
    if (!info.ok) {
      toast("境界未至，此地妖兽太强，尚不可往");
      return;
    }
    app.dirty = true;
    writeSave();
    renderAll();
    updateLive(now);
    openEncounterModal(info);
    announce("进入" + info.mapName + "，随机遇见 Lv." + info.enemy.level + "「" + info.enemy.name + "」。攻击还是逃跑？");
  }

  function openSectIntro(tierId) {
    if (app.modalOpen) return;
    var info = Game.getSectEncounter(app.state, tierId);
    if (!info.ok) {
      toast(info.reason === "previous" ? "先夺得前一擂魁首，再登此台" : (info.reason === "done" ? "此擂已夺魁" : "境界未至，擂台未开"));
      return;
    }
    var member = modalShell("battle-intro", "battleIntroTitle", "battle-modal", battleIntroBody(info, "sect", tierId));
    openModal(member, "battle-intro");
  }

  function finishBattle(res, now) {
    app.dirty = true;
    writeSave();
    renderAll();
    updateLive(now);
    Sound.clash();
    window.setTimeout(function () {
      if (res.win) Sound.battleWin(); else Sound.battleLose();
    }, 140);
    vibrate(res.win ? 24 : 14);
    openBattleResultModal(res);
    announce((res.win ? "斗法获胜：" : "斗法落败：") + res.enemy.name + "，" + res.roundCount + " 回合。" + res.endingText);
  }

  function doFightAdventure(button) {
    if (!app.modalOpen || app.modalKind !== "battle-intro") return;
    var chapterId = button.getAttribute("data-chapter");
    var encounterName = button.getAttribute("data-encounter");
    var now = Date.now();
    var res = Game.fightAdventureEncounter(app.state, chapterId, encounterName, now);
    if (!res.ok) {
      closeModal();
      renderAll();
      updateLive(now);
      toast(res.reason === "encounter" ? "妖兽已去，重寻一次吧" : "境界未至，此地暂不可战");
      return;
    }
    finishBattle(res, now);
  }

  function doFleeAdventure(button) {
    if (!app.modalOpen || app.modalKind !== "battle-intro") return;
    var chapterId = button.getAttribute("data-chapter");
    var now = Date.now();
    var res = Game.fleeAdventure(app.state, chapterId, now);
    if (!res.ok) { toast("山风忽紧，退路已断"); return; }
    app.dirty = true;
    writeSave();
    closeModal();
    renderAll();
    updateLive(now);
    Sound.tap();
    vibrate(6);
    toast("你敛息退走，未动干戈");
    announce("你选择逃跑，敛息退走。未得战利品，也未受伤。");
  }

  function doStartSectBattle(tierId) {
    if (!app.modalOpen) return;
    var now = Date.now();
    var res = Game.challengeSect(app.state, tierId, now);
    if (!res.ok) {
      closeModal();
      renderAll();
      updateLive(now);
      toast(res.reason === "previous" ? "需先夺得前一擂魁首" : (res.reason === "done" ? "此擂已夺魁" : "境界未至，擂台未开"));
      return;
    }
    finishBattle(res, now);
  }

  function fortuneRewardChips(fortune) {
    var r = fortune && fortune.reward ? fortune.reward : {};
    var chips = [];
    if (r.cultivation > 0) chips.push('<span class="reward-pill is-cult">修为 +' + fmtAmount(r.cultivation) + '</span>');
    if (r.qi > 0) chips.push('<span class="reward-pill">灵气 +' + fmtAmount(r.qi) + '</span>');
    if (r.herbs > 0) chips.push('<span class="reward-pill">青元草 +' + fmtInt(r.herbs) + '</span>');
    if (r.stones > 0) chips.push('<span class="reward-pill is-stone">灵石 +' + fmtInt(r.stones) + '</span>');
    if (r.attrPoints > 0) chips.push('<span class="reward-pill is-title">属性点 +' + r.attrPoints + '</span>');
    if (r.contribution > 0) chips.push('<span class="reward-pill is-contribution">宗门贡献 +' + fmtInt(r.contribution) + '</span>');
    (fortune && fortune.newTreasures ? fortune.newTreasures : []).forEach(function (item) {
      chips.push('<span class="reward-pill is-treasure">宝物 · ' + escapeHtml(item.name) + '</span>');
    });
    return chips;
  }

  function fortuneBoxHtml(fortune) {
    if (!fortune) return "";
    var chips = fortuneRewardChips(fortune);
    return '<div class="fortune-box" data-fortune="' + escapeHtml(fortune.id) + '">' +
      '<p class="fortune-kicker">机缘 · ' + escapeHtml(fortune.title) + '</p>' +
      '<p class="fortune-text">' + escapeHtml(fortune.text) + '</p>' +
      (chips.length ? '<div class="battle-reward-line fortune-rewards">' + chips.join("") + '</div>' : '') +
    '</div>';
  }

  function tasksReadyNoteHtml(tasks) {
    if (!tasks || !tasks.length) return "";
    return '<p class="result-note">宗门任务可交差：' + tasks.map(function (task) { return escapeHtml(task.name); }).join("、") + '</p>';
  }

  function openBattleResultModal(res) {
    var isAdventure = res.mode === "adventure";
    var win = !!res.win;
    var firstHunt = isAdventure && !!res.firstHunt;
    var tierComplete = !isAdventure && !!res.tierComplete;
    var kicker = isAdventure
      ? res.map.subtitle + " · 地图 Lv." + res.map.level + " · 妖兽 Lv." + res.enemy.level
      : "宗门大比 · " + res.tier.name + " · 第 " + (res.index + 1) + " / " + res.total + " 场";
    var title;
    if (!win) title = "且退一步";
    else if (isAdventure) title = firstHunt ? "初猎 · " + res.map.name : "胜 · " + res.enemy.name;
    else title = tierComplete ? "夺魁 · " + res.tier.title : "胜 · " + res.enemy.name;
    var note = win ? res.endingText : (res.timedOut
      ? "久持不下，你主动收手，留待来日再战。"
      : "你负伤退开，所幸道心未损。斗法点到为止，不伤性命。");
    if (!win) note += " 属性不变时，此战结局不会改变；可分配属性点或提升境界后再来。";
    var rewardHtml = "";
    var chips = [];
    if (res.huntLoot) {
      if (res.huntLoot.stones > 0) chips.push('<span class="reward-pill is-stone">灵石 +' + fmtInt(res.huntLoot.stones) + '</span>');
      if (res.huntLoot.qi > 0) chips.push('<span class="reward-pill">战利灵气 +' + fmtInt(res.huntLoot.qi) + '</span>');
    }
    if (firstHunt && res.gift) {
      if (res.gift.attrPoints > 0) chips.push('<span class="reward-pill is-title">属性点 +' + res.gift.attrPoints + '</span>');
      if (res.gift.qi > 0) chips.push('<span class="reward-pill">灵气 +' + fmtInt(res.gift.qi) + '</span>');
      if (res.gift.herbs > 0) chips.push('<span class="reward-pill">青元草 +' + fmtInt(res.gift.herbs) + '</span>');
      if (res.gift.stones > 0) chips.push('<span class="reward-pill is-stone">初猎灵石 +' + fmtInt(res.gift.stones) + '</span>');
    }
    if (!isAdventure && tierComplete && res.reward) {
      if (res.newTitle) chips.push('<span class="reward-pill is-title">称号 · ' + escapeHtml(res.newTitle) + '</span>');
      if (res.reward.attrPoints > 0) chips.push('<span class="reward-pill is-title">属性点 +' + res.reward.attrPoints + '</span>');
      if (res.reward.qi > 0) chips.push('<span class="reward-pill">灵气 +' + fmtInt(res.reward.qi) + '</span>');
      if (res.reward.herbs > 0) chips.push('<span class="reward-pill">青元草 +' + fmtInt(res.reward.herbs) + '</span>');
      if (res.reward.stones > 0) chips.push('<span class="reward-pill is-stone">首夺魁灵石 +' + fmtInt(res.reward.stones) + '</span>');
    }
    if (!isAdventure) {
      if (res.contributionEarned > 0) chips.push('<span class="reward-pill is-contribution">宗门贡献 +' + fmtInt(res.contributionEarned) + '</span>');
      if (res.titleContribution > 0) chips.push('<span class="reward-pill is-contribution">夺魁贡献 +' + fmtInt(res.titleContribution) + '</span>');
    }
    (res.newArts || []).forEach(function (art) {
      chips.push('<span class="reward-pill is-art">术法 · ' + escapeHtml(art.name) + '</span>');
    });
    (res.newTreasures || []).forEach(function (item) {
      chips.push('<span class="reward-pill is-treasure">宝物 · ' + escapeHtml(item.name) + '</span>');
    });
    if (chips.length) rewardHtml = '<div class="battle-reward-line">' + chips.join("") + '</div>';
    var playerPct = Math.max(0, Math.min(100, (res.playerHp / res.playerMaxHp) * 100));
    var enemyPct = Math.max(0, Math.min(100, (res.enemyHp / res.enemyMaxHp) * 100));
    var logs = res.rounds.map(function (line) {
      return '<p class="log-line is-' + line.actor + ' is-' + line.kind + '">' + escapeHtml(line.text) + '</p>';
    }).join("");
    var body =
      '<p class="modal-kicker">' + escapeHtml(kicker) + '</p>' +
      '<h3 class="battle-title ' + (win ? "is-win" : "is-lose") + '" id="battleResultTitle">' + escapeHtml(title) + '</h3>' +
      '<p class="battle-story battle-ending">' + escapeHtml(note) + '</p>' +
      rewardHtml +
      tasksReadyNoteHtml(res.tasksReady) +
      fortuneBoxHtml(res.fortune) +
      '<div class="duel-result" aria-label="双方余下气血">' +
        '<div class="duel-result-row"><div><span>你</span><strong>' + fmtInt(res.playerHp) + ' / ' + fmtInt(res.playerMaxHp) + '</strong></div><div class="hp-bar"><span style="width:' + playerPct.toFixed(1) + '%"></span></div></div>' +
        '<div class="duel-result-row is-enemy"><div><span>' + escapeHtml(res.enemy.name) + '</span><strong>' + fmtInt(res.enemyHp) + ' / ' + fmtInt(res.enemyMaxHp) + '</strong></div><div class="hp-bar"><span style="width:' + enemyPct.toFixed(1) + '%"></span></div></div>' +
      '</div>' +
      '<details class="battle-log-wrap" open><summary>斗法实录 · ' + res.roundCount + ' 回合</summary><div class="battle-log" id="battleLog">' + logs + '</div></details>' +
      '<button class="primary-btn" type="button" data-action="close-modal" data-autofocus>' +
        (win ? (isAdventure ? (firstHunt ? "收下馈赠" : "收剑") : (tierComplete ? "收剑入囊" : "收剑")) : "先退一步") + '</button>';
    openModal(modalShell("battle-result", "battleResultTitle", "battle-modal battle-result-modal", body), "battle-result");
  }

  function setAdventureMode(mode) {
    if (mode !== "adventure" && mode !== "travel") return;
    app.adventureMode = mode;
    renderAll();
    updateLive(Date.now());
  }

  function setCaveMode(mode) {
    if (mode !== "choose" && mode !== "cultivation" && mode !== "forge") return;
    app.caveMode = mode;
    Sound.tap();
    renderAll();
    updateLive(Date.now());
    var scroll = byId("mainScroll");
    if (scroll) scroll.scrollTop = 0;
    var root = byId("caveContent");
    if (root) {
      var first = root.querySelector(".cave-choice, .cave-back");
      if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    }
  }

  function setSectTab(tab) {
    if (["tasks", "shop", "duels"].indexOf(tab) < 0) return;
    app.sectTab = tab;
    Sound.tap();
    renderAll();
    updateLive(Date.now());
    var target = $('[data-action="sect-tab"][data-tab="' + tab + '"]');
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  function actionRewardChip(label, cls) {
    return '<span class="reward-pill' + (cls ? " " + cls : "") + '">' + escapeHtml(label) + '</span>';
  }

  function openActionResultModal(res) {
    var isTrain = res.mode === "train";
    var kicker = res.map.subtitle + " · " + (isTrain ? "静修" : "寻宝");
    var title = isTrain ? "静修所得" : "寻宝归来";
    var story = isTrain
      ? "你在「" + res.map.name + "」寻了一处背风的地方坐下，按功法运转周天。山气入息，修为在丹田里缓缓沉下去。"
      : "你在「" + res.map.name + "」的旧径、石缝与树根之间细细搜寻，得了几样东西。";
    var chips = [];
    if (isTrain) {
      if (res.cultivation > 0) chips.push(actionRewardChip("修为 +" + fmtAmount(res.cultivation), "is-cult"));
      if (res.qi > 0) chips.push(actionRewardChip("灵气 +" + fmtInt(res.qi)));
    } else {
      if (res.stones > 0) chips.push(actionRewardChip("灵石 +" + fmtInt(res.stones), "is-stone"));
      if (res.qi > 0) chips.push(actionRewardChip("灵气 +" + fmtInt(res.qi)));
      if (res.herbs > 0) chips.push(actionRewardChip("青元草 +" + fmtInt(res.herbs)));
      (res.newTreasures || []).forEach(function (item) { chips.push(actionRewardChip("宝物 · " + item.name, "is-treasure")); });
    }
    var cooldownNote = isTrain
      ? "需调息 " + formatDurationShort(E.TRAIN_COOLDOWN_SECONDS) + " 方可再次静修。静修所得与当前修炼速度、地图灵韵有关。"
      : "此图气机需 " + formatDurationShort(E.SEEK_COOLDOWN_SECONDS) + " 方得再寻。寻宝必得灵石，偶得灵草、灵气、凡品宝物，运气好还会撞见机缘。";
    var body =
      '<p class="modal-kicker">' + escapeHtml(kicker) + '</p>' +
      '<h3 class="battle-title is-win" id="actionResultTitle">' + title + '</h3>' +
      '<p class="battle-story">' + escapeHtml(story) + '</p>' +
      (chips.length ? '<div class="reward-summary action-rewards">' + chips.join("") + '</div>' : '') +
      fortuneBoxHtml(res.fortune) +
      tasksReadyNoteHtml(res.tasksReady) +
      '<p class="action-cooldown-note">' + escapeHtml(cooldownNote) + '</p>' +
      '<button class="primary-btn" type="button" data-action="close-modal" data-autofocus>收下</button>';
    openModal(modalShell("action-result", "actionResultTitle", "battle-modal action-result-modal", body), "action-result");
  }

  function doTrainLocation(button) {
    if (app.modalOpen) return;
    var chapterId = button.getAttribute("data-chapter");
    var now = Date.now();
    var res = Game.trainAtLocation(app.state, chapterId, now);
    if (!res.ok) {
      if (res.reason === "cooldown") toast("山中气机未定，尚需调息 " + fmtClockMs(res.remainingMs));
      else if (res.reason === "realm") toast("此处地图尚未开启");
      else toast("此刻无法静修");
      updateLive(now);
      return;
    }
    app.dirty = true;
    Sound.tap();
    vibrate(10);
    writeSave();
    renderAll();
    updateLive(now);
    openActionResultModal(res);
    announce("在" + res.mapName + "静修，修为 +" + fmtAmount(res.cultivation) + "，灵气 +" + fmtInt(res.qi) + "。");
  }

  function doSeekLocation(button) {
    if (app.modalOpen) return;
    var chapterId = button.getAttribute("data-chapter");
    var now = Date.now();
    var res = Game.seekAtLocation(app.state, chapterId, now);
    if (!res.ok) {
      if (res.reason === "cooldown") toast("此山气机未定，还需 " + fmtClockMs(res.remainingMs) + " 再寻");
      else if (res.reason === "realm") toast("此处地图尚未开启");
      else toast("此刻无法寻宝");
      updateLive(now);
      return;
    }
    app.dirty = true;
    Sound.harvest();
    vibrate(10);
    writeSave();
    renderAll();
    updateLive(now);
    openActionResultModal(res);
    announce("在" + res.mapName + "寻宝，得灵石 " + res.stones + "。" + (res.fortune ? "机缘：" + res.fortune.title + "。" : ""));
  }

  function doBuildFormation(button) {
    if (app.modalOpen) return;
    var method = button.getAttribute("data-method");
    var now = Date.now();
    var res = Game.buildFormation(app.state, method, now);
    if (!res.ok) {
      if (res.reason === "stones") toast("灵石不足，尚差 " + fmtInt(res.cost - app.state.stones));
      else if (res.reason === "realm") toast("自己布置需达到" + E.REALMS[res.needRealm].name);
      else if (res.reason === "max") toast("九阶聚灵阵已成，已臻圆满");
      else toast("此阵暂时无法布置");
      return;
    }
    app.dirty = true;
    Sound.breakthrough();
    vibrate(20);
    writeSave();
    renderAll();
    updateLive(now);
    toast("阵成 · " + res.name + " · " + (method === "self" ? "亲自布置" : "请阵师代布"));
    announce("聚灵阵已成：" + res.name + "，修炼速度 " + fmtSpeed(res.speed) + "。");
    var card = byId("formationCard");
    if (card) {
      try { card.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" }); } catch (err) { /* ignore */ }
    }
  }

  function doAcceptTask(button) {
    var id = button.getAttribute("data-task");
    var res = Game.acceptTask(app.state, id);
    if (!res.ok) {
      if (res.reason === "active") toast("这件差事已在手上了");
      return;
    }
    app.dirty = true;
    Sound.tap();
    vibrate(7);
    writeSave();
    renderAll();
    updateLive(Date.now());
    toast("已接取 · " + res.task.name);
    announce("已接取宗门任务：" + res.task.name + "。" + res.task.desc);
    var focus = $('[data-task-card="' + id + '"] .task-btn');
    if (focus) { try { focus.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  function doClaimTask(button) {
    var id = button.getAttribute("data-task");
    var now = Date.now();
    var res = Game.claimTask(app.state, id, now);
    if (!res.ok) {
      if (res.reason === "incomplete") toast("差事尚未办完，进度 " + res.progress + " / " + res.task.target);
      else toast("此任务当前不可交差");
      return;
    }
    app.dirty = true;
    Sound.harvest();
    vibrate(14);
    writeSave();
    renderAll();
    updateLive(now);
    var msg = "交差 · " + res.name + " · 贡献 +" + res.contribution + (res.stones ? " · 灵石 +" + res.stones : "");
    if (res.rankUp) msg += " · 晋升" + res.rankUp.name;
    toast(msg);
    announce("任务交差：" + res.name + "，获得贡献 " + res.contribution + " 点。" + (res.rankUp ? "弟子品阶晋升为" + res.rankUp.name + "。" : ""));
    var focus = $('[data-task-card="' + id + '"] .task-btn');
    if (focus) { try { focus.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  function doExchangeTreasure(button) {
    var id = button.getAttribute("data-treasure");
    var now = Date.now();
    var res = Game.exchangeTreasure(app.state, id, now);
    if (!res.ok) {
      if (res.reason === "contribution") toast("贡献不足，尚差 " + fmtInt(res.cost - app.state.sect.contribution) + " 点");
      else if (res.reason === "owned") toast("此宝物已在囊中");
      else toast("贡献阁暂无此物");
      return;
    }
    app.dirty = true;
    Sound.harvest();
    vibrate(14);
    writeSave();
    renderAll();
    updateLive(now);
    toast("已兑换 · " + res.name + " · 余 " + fmtInt(res.contribution) + " 贡献");
    announce("从贡献阁换得「" + res.name + "」。" + (res.granted && res.granted.equipped ? "已自动佩戴。" : "可在个人面板装备。"));
    var focus = $('[data-shop-item="' + id + '"] .entry-btn');
    if (focus) { try { focus.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  /* ---------- 实时刷新 ---------- */
  function upgradeEffectText(state, key) {
    var def = E.UPGRADES[key];
    var level = state.upgrades[key] || 0;
    var maxed = !!def.maxLevel && level >= def.maxLevel;
    var cur = Game.getCultivationSpeed(state);
    var next = cur + (maxed ? 0 : def.speedPerLevel);
    var text = "修炼速度 " + fmtSpeed(cur) + " → " + fmtSpeed(next) + "（每重 " + fmtBonusPct(def.speedPerLevel) + "）";
    if (maxed) return "修炼速度 " + fmtSpeed(cur) + " · 第 " + def.maxLevel + " 重圆满";
    if (!def.unlockStage || state.realm >= def.unlockStage) return text;
    return "参悟后 · 修炼速度 " + fmtSpeed(cur) + " → " + fmtSpeed(next) + "（每重 " + fmtBonusPct(def.speedPerLevel) + "）";
  }

  function updateUpgradeCards() {
    var s = app.state;
    E.UPGRADE_KEYS.forEach(function (key) {
      var card = $('[data-upgrade-card="' + key + '"]');
      if (!card) return;
      var def = E.UPGRADES[key];
      var info = Game.getUpgradeInfo(s, key);
      var level = s.upgrades[key];
      setText($("[data-upgrade-level]", card), level === 0 ? "尚未参悟" : "第 " + level + " 重");
      setText($("[data-upgrade-effect]", card), upgradeEffectText(s, key));
      toggleClass(card, "is-locked", !info.unlocked);
      toggleClass(card, "is-affordable", info.affordable);
      var btn = $("[data-action='buy-upgrade']", card);
      var label;
      var canClick = false;
      if (!info.unlocked) {
        label = E.REALMS[def.unlockStage].name + "开启";
      } else if (info.maxed) {
        label = "已臻圆满";
      } else if (info.affordable) {
        label = "参悟 · " + fmtInt(info.cost) + " 灵气";
        canClick = true;
      } else {
        label = "灵气不足 · " + fmtInt(info.cost);
      }
      setText(btn, label);
      setDisabled(btn, !canClick);
    });
    var speedNode = $("[data-tech-speed]");
    if (speedNode) setText(speedNode, fmtSpeed(Game.getCultivationSpeed(s)));
  }

  function plotState(plot, now, growMs) {
    if (!plot.plantedAt) return { stage: "empty", progress: 0 };
    if (now >= plot.readyAt) return { stage: "ready", progress: 1, remainingMs: 0 };
    var total = Math.max(1, plot.readyAt - plot.plantedAt);
    return { stage: "growing", progress: Math.max(0, Math.min(1, (now - plot.plantedAt) / total)), remainingMs: Math.max(0, plot.readyAt - now) };
  }

  function updateFormationLive() {
    var s = app.state;
    var info = Game.getFormationStatus(s);
    var next = info.next;
    setText($("[data-formation-bonus]"), fmtBonusPct(info.bonus));
    setText($("[data-formation-stones]"), fmtInt(s.stones));
    var selfBtn = $('[data-action="build-formation"][data-method="self"]');
    var hireBtn = $('[data-action="build-formation"][data-method="hire"]');
    if (next && selfBtn) {
      var canSelf = s.realm >= next.selfRealm && s.stones >= next.ownCost;
      selfBtn.disabled = !canSelf;
      selfBtn.classList.toggle("is-realm-locked", s.realm < next.selfRealm);
      selfBtn.classList.toggle("is-poor", s.realm >= next.selfRealm && s.stones < next.ownCost);
      selfBtn.title = s.realm < next.selfRealm
        ? "需达到" + E.REALMS[next.selfRealm].name + "方能自己布置"
        : (s.stones < next.ownCost ? "灵石不足，尚需 " + fmtInt(next.ownCost - s.stones) : "自己布置 · 灵石 " + fmtInt(next.ownCost));
    }
    if (next && hireBtn) {
      var canHire = s.stones >= next.hireCost;
      hireBtn.disabled = !canHire;
      hireBtn.classList.toggle("is-poor", !canHire);
      hireBtn.title = canHire ? "请阵师代布 · 灵石 " + fmtInt(next.hireCost) : "灵石不足，尚需 " + fmtInt(next.hireCost - s.stones);
    }
  }

  function updateCaveLive(now) {
    var s = app.state;
    if (s.realm < 1) return;
    updateFormationLive();
    var g = Game.getGardenStats(s);
    var effects = Game.getEffects(s);
    setText($("[data-herbs]"), fmtInt(s.herbs));
    setText($("[data-garden-tag]"), "每畦 " + g.yieldPerPlot + " 株");
    setText($("[data-garden-grow]"), String(g.growSeconds));
    var readyCount = 0;
    var emptyCount = 0;
    var minRemain = Infinity;
    $all("[data-plot]").forEach(function (node, index) {
      var plot = s.garden.plots[index] || { plantedAt: null, readyAt: null };
      var ps = plotState(plot, now);
      if (node.getAttribute("data-stage") !== ps.stage) node.setAttribute("data-stage", ps.stage);
      node.style.setProperty("--plot-progress", (ps.progress * 100).toFixed(1));
      var statusNode = $("[data-plot-status]", node);
      var timeNode = $("[data-plot-time]", node);
      if (ps.stage === "empty") {
        emptyCount++;
        setText(statusNode, "空畦");
        setText(timeNode, "待播种");
        node.setAttribute("aria-label", "第 " + (index + 1) + " 畦：空畦");
      } else if (ps.stage === "ready") {
        readyCount++;
        setText(statusNode, "可采收");
        setText(timeNode, "可收 " + g.yieldPerPlot + " 株");
        node.setAttribute("aria-label", "第 " + (index + 1) + " 畦：青元草已成熟，可采收");
      } else {
        minRemain = Math.min(minRemain, ps.remainingMs);
        setText(statusNode, "生长中");
        setText(timeNode, fmtClockMs(ps.remainingMs) + " 后");
        node.setAttribute("aria-label", "第 " + (index + 1) + " 畦：青元草生长中，尚有 " + Math.ceil(ps.remainingMs / 1000) + " 秒");
      }
    });

    var tendBtn = byId("tendBtn");
    if (tendBtn) {
      if (readyCount > 0) {
        setText(tendBtn, "收成并续种 · " + readyCount + " 畦可采");
        tendBtn.disabled = false;
        tendBtn.classList.add("is-ready");
      } else if (emptyCount > 0) {
        setText(tendBtn, emptyCount === E.PLOT_COUNT ? "播下青元草 · 三畦" : "播下余下 " + emptyCount + " 畦");
        tendBtn.disabled = false;
        tendBtn.classList.remove("is-ready");
      } else {
        setText(tendBtn, "灵草生长中 · " + fmtClockMs(minRemain === Infinity ? 0 : minRemain));
        tendBtn.disabled = true;
        tendBtn.classList.remove("is-ready");
      }
    }

    setText($("[data-garden-up-level]"), "春雨诀 · 第 " + g.level + " 重");
    if (g.maxed) {
      setText($("[data-garden-up-effect]"), "已至十二重 · 每畦 " + g.yieldPerPlot + " 株 · 成熟 " + g.growSeconds + " 秒");
    } else {
      setText($("[data-garden-up-effect]"), "下一重：每畦 " + g.nextYieldPerPlot + " 株 · 成熟 " + g.nextGrowSeconds + " 秒");
    }
    var upBtn = $("[data-action='upgrade-garden']");
    if (upBtn) {
      var canUp = !g.maxed && s.herbs >= g.upgradeCost;
      if (g.maxed) setText(upBtn, "已臻圆满");
      else if (canUp) setText(upBtn, "参悟 · 草 ×" + fmtInt(g.upgradeCost));
      else setText(upBtn, "草不足 · " + fmtInt(g.upgradeCost));
      setDisabled(upBtn, !canUp);
    }

    E.PILL_KEYS.forEach(function (id) {
      var recipe = $('[data-recipe="' + id + '"]');
      if (!recipe) return;
      var count = s.pills[id];
      var cost = Game.getPillCost(s, id);
      var btn = $("[data-action='craft-pill']", recipe);
      var enoughHerbs = s.herbs >= cost.herbs;
      var enoughQi = s.qi >= cost.qi;
      setText($("[data-pill-count]", recipe), "已服 " + fmtInt(count) + " 枚");
      setText($("[data-pill-bonus]", recipe), (id === "qi" ? "灵气产出 +" : "修为获取 +") + Math.round(count * 2) + "%");
      setText($("[data-pill-cost]", recipe), "青元草 " + fmtInt(cost.herbs) + " · 灵气 " + fmtInt(cost.qi));
      var canCraft = enoughHerbs && enoughQi;
      setText(btn, canCraft ? "开炉炼制" : (!enoughHerbs ? "青元草不足" : "灵气不足"));
      setDisabled(btn, !canCraft);
    });

    var bpKey = null;
    for (var k in E.BREAK_PILLS) if (E.BREAK_PILLS[k].fromStage === s.realm) bpKey = k;
    var bpCard = bpKey ? $('[data-break-pill="' + bpKey + '"]') : null;
    if (bpCard) {
      var bp = E.BREAK_PILLS[bpKey];
      var have = s.pills.breakthrough[bpKey] > 0;
      var bpBtn = $("[data-action='craft-break-pill']", bpCard);
      var bpEnoughHerbs = s.herbs >= bp.herbs;
      var bpEnoughQi = s.qi >= bp.qi;
      setText($("[data-break-cost]", bpCard), "青元草 " + fmtInt(bp.herbs) + " · 灵气 " + fmtInt(bp.qi));
      if (have) {
        setText(bpBtn, "已炼成 · 待破境");
        setDisabled(bpBtn, true);
        bpCard.classList.add("is-ready");
      } else {
        var canBp = bpEnoughHerbs && bpEnoughQi;
        setText(bpBtn, canBp ? "开炉炼制" : (!bpEnoughHerbs ? "青元草不足" : "灵气不足"));
        setDisabled(bpBtn, !canBp);
        bpCard.classList.remove("is-ready");
      }
    }
  }

  function updateTravelLive(now) {
    var s = app.state;
    if (s.realm < 2) return;
    var ts = Game.getTravelState(s, now);
    var active = ts.active;
    var card = byId("journeyCard");
    if (active && card) {
      card.classList.toggle("is-ready", ts.ready);
      setText($("[data-journey-kicker]", card), ts.ready ? "行囊已归" : "云游途中");
      var fill = $("[data-journey-progress]", card);
      if (fill) fill.style.width = (ts.progress * 100).toFixed(2) + "%";
      setText($("[data-journey-status]", card), ts.ready ? "已归庐，待你收取行囊" : "尚在途中 · " + fmtClockMs(ts.remainingMs));
      var jbtn = $("[data-journey-btn]", card);
      if (jbtn) {
        setDisabled(jbtn, !ts.ready);
        setText(jbtn, ts.ready ? "收取行囊" : "尚未归来");
      }
    }
    E.TRAVELS.forEach(function (dest) {
      var dcard = $('[data-travel-card="' + dest.id + '"]');
      if (!dcard) return;
      var unlocked = s.realm >= dest.unlockStage;
      var isActive = !!active && active.id === dest.id;
      var isReady = isActive && ts.ready;
      toggleClass(dcard, "is-locked", !unlocked);
      toggleClass(dcard, "is-active", isActive);
      setText($("[data-discovery-count]", dcard), "见闻 " + s.travel.discovered[dest.id] + " / " + dest.notes.length);
      var btn = $("[data-travel-button]", dcard);
      var label;
      var can = false;
      if (!unlocked) {
        label = E.REALMS[dest.unlockStage].name + "开启";
      } else if (isActive) {
        label = isReady ? "先收行囊" : "正在此间";
      } else if (active) {
        label = ts.ready ? "先收行囊" : "行囊未归";
      } else {
        label = "启程";
        can = true;
      }
      setText(btn, label);
      setDisabled(btn, !can);
    });
    var stats = Game.getStats(s);
    setText($("[data-stat='day']"), "第 " + stats.day + " 日");
    setText($("[data-stat='taps']"), fmtInt(stats.taps) + " 次");
    setText($("[data-stat='trips']"), fmtInt(stats.trips) + " 次");
    setText($("[data-stat='pills']"), fmtInt(stats.pillsTaken) + " 枚");
  }

  function updateLive(now) {
    if (!app.state) return;
    now = typeof now === "number" && isFinite(now) ? now : Date.now();
    app.now = now;
    var s = app.state;
    var effects = Game.getEffects(s);
    var realm = Game.getRealm(s);
    var next = Game.getNextRealm(s);
    var req = Game.getRequirement(s);
    var status = Game.getBreakthroughStatus(s);
    var final = !next;

    setText(byId("realmName"), realm.name);
    setText(byId("chapterLabel"), realm.chapter);
    setText(byId("realmQuote"), realm.quote);
    document.title = "云岫问道 · " + realm.name;

    setText(byId("resQi"), fmtAmount(s.qi));
    setText(byId("resQiRate"), "+" + fmtRate(effects.passiveQiPerSec) + " / 息");
    if (s.realm >= 1) {
      setText(byId("resHerbs"), fmtInt(s.herbs));
      setText(byId("resHerbSub"), "灵田每畦 " + Game.getGardenStats(s).yieldPerPlot + " 株");
    } else {
      setText(byId("resHerbs"), "未启");
      setText(byId("resHerbSub"), "炼气二层开田");
    }
    setText(byId("resStones"), fmtAmount(s.stones));
    setText(byId("resSpeed"), fmtSpeed(effects.cultivationSpeed));
    setText(byId("resRealmHint"), next ? "下一境" : "已圆满");
    setText(byId("orbGain"), "+" + fmtRate(effects.tapQi) + " 灵气");
    setText(byId("cultRate"), "+" + fmtRate(effects.passiveCultivationPerSec));
    setText(byId("cultSpeed"), "修炼速度 " + fmtSpeed(effects.cultivationSpeed) + (effects.cultivating ? "" : " · 已停功"));

    var cultValue = byId("cultValue");
    var cultReq = byId("cultReq");
    var fill = byId("cultFill");
    var track = byId("cultTrack");
    if (!isFinite(req)) {
      setText(cultValue, "圆满");
      setText(cultReq, "· 大道无涯");
      if (fill) fill.style.width = "100%";
      if (track) {
        track.setAttribute("aria-valuenow", "100");
        track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuetext", "已证" + realm.name + "，大道无涯");
      }
    } else {
      var pct = Math.max(0, Math.min(100, (s.cultivation / req) * 100));
      setText(cultValue, fmtAmount(s.cultivation));
      setText(cultReq, "/ " + fmtAmount(req));
      if (fill) fill.style.width = pct.toFixed(2) + "%";
      if (track) {
        track.setAttribute("aria-valuenow", String(Math.round(s.cultivation * 100) / 100));
        track.setAttribute("aria-valuemax", String(req));
        track.setAttribute("aria-valuetext", fmtAmount(s.cultivation) + " / " + fmtAmount(req) + " 修为");
      }
    }

    var card = byId("cultivationCard");
    var breakBtn = byId("breakBtn");
    var breakLabel = byId("breakLabel");
    var hint = byId("cultHint");
    var tapHint = byId("tapCultHint");
    var counted = isFinite(req) ? Math.max(0, req - s.cultivation) : 0;
    var tapped = isFinite(req) ? Math.min(counted, effects.tapCultivation) : effects.tapCultivation;
    toggleClass(card, "is-ready", status.ok || status.reason === "pill");
    breakBtn.classList.remove("is-ready", "is-pill", "is-max");

    if (status.reason === "max") {
      breakBtn.disabled = true;
      breakBtn.classList.add("is-max");
      setText(breakLabel, "此界圆满 · 大道无涯");
      setText(hint, "化神初期 · 此界修行已臻圆满");
      setText(tapHint, "仍可吐纳聚气");
    } else if (status.reason === "cultivation") {
      breakBtn.disabled = true;
      setText(breakLabel, "修为未满 · 尚需 " + fmtAmount(counted) + " 修为");
      setText(hint, "距" + next.name + " · 尚需 " + fmtAmount(counted) + " 修为");
      setText(tapHint, "吐纳 +" + fmtAmount(tapped) + " 修为");
    } else if (status.reason === "pill") {
      breakBtn.disabled = false;
      breakBtn.classList.add("is-ready", "is-pill");
      setText(breakLabel, "修为已满 · 需" + status.pill.name + "，前往丹房");
      setText(hint, "修为已满 · 丹炉尚缺 " + status.pill.name);
      setText(tapHint, "吐纳只聚灵气");
    } else {
      breakBtn.disabled = false;
      breakBtn.classList.add("is-ready");
      setText(breakLabel, "叩问天门 · 破入" + next.name);
      setText(hint, "修为已满，可叩问天门");
      setText(tapHint, "吐纳只聚灵气");
    }

    var guide = byId("guideTip");
    if (guide) guide.hidden = !(s.realm === 0 && !s.flags.guideDismissed);
    var cultivating = s.cultivating !== false;
    var meditationState = byId("meditationState");
    if (meditationState) {
      setText(meditationState, cultivating ? "打坐中 · 灵气自聚" : "已停功 · 点此继续修炼");
      setDisabled(meditationState, cultivating);
      meditationState.classList.toggle("is-paused", !cultivating);
      meditationState.setAttribute("aria-label", cultivating ? "正在打坐修炼" : "已停止修炼，点击继续修炼");
    }
    setText(byId("meditationNote"), cultivating ? "外事会停功，回此续修" : "灵息已停 · 请手动继续");
    var heroWrap = $(".hero-wrap");
    if (heroWrap) heroWrap.classList.toggle("is-paused", !cultivating);
    if (qiFlow.ready) {
      if (!cultivating || app.tab !== "practice" || document.hidden) stopQiFlow();
      else startQiFlow();
    }
    applyQuickSoundUI();
    updateUpgradeCards();
    updateCaveLive(now);
    updateTravelLive(now);
    updateAdventureLive(now);
  }

  function renderAll() {
    var active = document.activeElement;
    var focusAction = active && active.getAttribute ? active.getAttribute("data-action") : null;
    var focusKey = active && active.getAttribute ? active.getAttribute("data-key") : null;
    var focusId = active && active.getAttribute ? active.getAttribute("data-id") : null;
    var focusTravel = active && active.getAttribute ? active.getAttribute("data-travel-id") : null;
    var focusAttr = active && active.getAttribute ? active.getAttribute("data-attr") : null;
    var focusMode = active && active.getAttribute ? active.getAttribute("data-mode") : null;
    var focusTrait = active && active.getAttribute ? active.getAttribute("data-trait") : null;
    var focusChapter = active && active.getAttribute ? active.getAttribute("data-chapter") : null;
    var focusTier = active && active.getAttribute ? active.getAttribute("data-tier") : null;
    buildCharacter();
    buildCave();
    buildSect();
    buildAdventure();
    buildTravel();
    updateLive(app.now || Date.now());
    if (focusAction) {
      var selector = '[data-action="' + focusAction + '"]';
      if (focusKey) selector += '[data-key="' + focusKey + '"]';
      if (focusId) selector += '[data-id="' + focusId + '"]';
      if (focusTravel) selector += '[data-travel-id="' + focusTravel + '"]';
      if (focusAttr) selector += '[data-attr="' + focusAttr + '"]';
      if (focusMode) selector += '[data-mode="' + focusMode + '"]';
      if (focusTrait) selector += '[data-trait="' + focusTrait + '"]';
      if (focusChapter) selector += '[data-chapter="' + focusChapter + '"]';
      if (focusTier) selector += '[data-tier="' + focusTier + '"]';
      // 同一动作可能同时出现在人物页与历练页的角色卡中，优先把焦点还给当前页面的按钮。
      var replacement = $('.page[data-page="' + app.tab + '"] ' + selector) || $(selector);
      if (replacement && !replacement.disabled) {
        try { replacement.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }
  }

  /* ---------- 动作 ---------- */
  function animateTap(button, event, result) {
    if (!button) return;
    button.classList.remove("is-tapped");
    void button.offsetWidth;
    button.classList.add("is-tapped");
    window.setTimeout(function () { button.classList.remove("is-tapped"); }, 330);
    if (reducedMotion()) return;
    var rect = button.getBoundingClientRect();
    var usePointer = event && typeof event.clientX === "number" &&
      (event.clientX > 0 || event.clientY > 0) &&
      event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
    var x = usePointer ? event.clientX - rect.left : rect.width / 2;
    var y = usePointer ? event.clientY - rect.top : rect.height / 2;
    var existing = $all(".qi-mote", button);
    for (var i = 0; i < Math.max(0, 2 - Math.floor(existing.length / 2)); i++) {
      var mote = document.createElement("span");
      mote.className = "qi-mote";
      mote.setAttribute("aria-hidden", "true");
      mote.style.left = x + "px";
      mote.style.top = y + "px";
      mote.style.setProperty("--dx", (Math.random() * 62 - 31).toFixed(0) + "px");
      mote.style.setProperty("--dy", (-42 - Math.random() * 36).toFixed(0) + "px");
      mote.style.animationDelay = (i * 45) + "ms";
      button.appendChild(mote);
      window.setTimeout((function (node) {
        return function () { if (node.parentNode) node.parentNode.removeChild(node); };
      })(mote), 1200);
    }
    var floats = $all(".float-gain", button);
    if (floats.length < 2) {
      var gain = document.createElement("span");
      gain.className = "float-gain";
      gain.setAttribute("aria-hidden", "true");
      gain.textContent = "灵气 +" + fmtRate(result.qi);
      button.appendChild(gain);
      window.setTimeout(function () { if (gain.parentNode) gain.parentNode.removeChild(gain); }, 930);
    }
  }

  function doResumeCultivation() {
    if (app.modalOpen) return;
    var now = Date.now();
    var wasStopped = app.state.cultivating === false;
    var res = Game.resumeCultivation(app.state, now);
    if (!res.ok) return;
    app.dirty = true;
    Sound.buy();
    vibrate(8);
    writeSave();
    if (app.tab !== "practice") switchTab("practice", true);
    updateLive(now);
    if (wasStopped) {
      toast("重续修炼 · " + fmtSpeed(res.speed) + " 修炼速度");
      announce("继续修炼，灵气开始自行汇聚。");
    }
  }

  function doForgeArtifact(button) {
    if (app.modalOpen) return;
    var id = button.getAttribute("data-recipe");
    var now = Date.now();
    var res = Game.forgeArtifact(app.state, id, now);
    if (!res.ok) {
      if (res.reason === "stones") toast("灵石不足，尚差 " + fmtInt(res.cost - app.state.stones));
      else if (res.reason === "herbs") toast("青元草不足，尚差 " + fmtInt(res.cost - app.state.herbs));
      else if (res.reason === "locked") toast("境界未至，炉火尚不可炼此器");
      else if (res.reason === "owned") toast("此器已炼成，无需再炼");
      else toast("炼器炉火暂不可用");
      return;
    }
    app.dirty = true;
    Sound.breakthrough();
    vibrate(18);
    writeSave();
    renderAll();
    updateLive(now);
    var fitted = res.granted && res.granted.equipped;
    toast("器成 · " + res.name + (fitted ? " · 已自动佩戴" : " · 可在人物页装备"));
    announce("炼器成功：「" + res.name + "」。" + (fitted ? "已自动佩戴。" : "可在人物页装备。"));
    var focus = $('[data-action="forge-artifact"][data-recipe="' + id + '"]');
    if (focus) { try { focus.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  function doTap(button, event) {
    if (app.modalOpen) return;
    var now = Date.now();
    var res = Game.tap(app.state, now);
    app.dirty = true;
    animateTap(button, event, res);
    Sound.tap();
    vibrate(7);
    updateLive(now);
    if (res.offline) openOfflineModal(res.offline);
    else if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doBreakthrough() {
    if (app.modalOpen) return;
    var now = Date.now();
    var res = Game.breakthrough(app.state, now);
    if (!res.ok) {
      if (res.reason === "pill") {
        Sound.harvest();
        switchTab("cave", true);
        setCaveMode("forge");
        toast("修为已满，尚缺 " + res.pill.name + "，已到炼器·丹房");
        window.setTimeout(function () {
          var target = $("[data-break-pill]");
          if (target) {
            try { target.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" }); } catch (err) { target.scrollIntoView(); }
          }
        }, 120);
      } else if (res.reason === "cultivation") {
        toast("修为尚浅，再静候片刻");
      } else {
        toast("此界修行已臻圆满");
      }
      updateLive(now);
      return;
    }
    Sound.breakthrough();
    vibrate(32);
    renderAll();
    updateLive(now);
    writeSave();
    openBreakthroughModal(res);
    announce("破境成功，已至" + res.realm.name + "。" + res.realm.quote + (res.attrPoints ? "根骨所得，属性点加 " + res.attrPoints + "。" : "") +
      (res.newArts && res.newArts.length ? "悟得" + res.newArts.map(function (art) { return art.name; }).join("、") + "。" : ""));
  }

  function doBuyUpgrade(button) {
    var key = button.getAttribute("data-key");
    var now = Date.now();
    var res = Game.buyUpgrade(app.state, key, now);
    if (!res.ok) {
      if (res.reason === "qi") toast("灵气尚浅，再吐纳片刻");
      else if (res.reason === "locked") toast("境界未至，此卷暂不可参悟");
      return;
    }
    Sound.buy();
    vibrate(10);
    app.dirty = true;
    renderAll();
    updateLive(now);
    var speed = Game.getCultivationSpeed(app.state);
    toast(res.name + " · 第 " + res.level + " 重 · 修炼速度 " + fmtSpeed(speed) +
      (res.tasksReady && res.tasksReady.length ? " · 宗门任务可交差" : ""));
    announce(res.name + "已参悟至第 " + res.level + " 重，修炼速度 " + fmtSpeed(speed) + "。" +
      (res.tasksReady && res.tasksReady.length ? "宗门任务「" + res.tasksReady.map(function (task) { return task.name; }).join("、") + "」可交差。" : ""));
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doTendGarden() {
    var now = Date.now();
    var res = Game.tendGarden(app.state, now);
    if (!res.ok) return;
    if (!res.harvested && !res.planted) return;
    app.dirty = true;
    if (res.harvested > 0) { Sound.harvest(); vibrate(14); }
    var parts = [];
    if (res.herbs > 0) parts.push("收得青元草 ×" + res.herbs);
    if (res.planted > 0) parts.push(res.harvested > 0 ? "已续种" : "已播下 " + res.planted + " 畦");
    renderAll();
    updateLive(now);
    toast(parts.join(" · "));
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doUpgradeGarden() {
    var now = Date.now();
    var res = Game.buyGardenUpgrade(app.state, now);
    if (!res.ok) {
      if (res.reason === "herbs") toast("青元草不足，待灵田再收一茬");
      return;
    }
    Sound.buy();
    vibrate(10);
    app.dirty = true;
    renderAll();
    updateLive(now);
    toast("春雨诀 · 第 " + res.level + " 重");
    announce("春雨诀已参悟至第 " + res.level + " 重。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doCraftPill(button) {
    var id = button.getAttribute("data-id");
    var now = Date.now();
    var res = Game.craftPill(app.state, id, now);
    if (!res.ok) {
      if (res.reason === "herbs") toast("青元草不足，且待灵田收成");
      else if (res.reason === "qi") toast("灵气不足，且再吐纳片刻");
      return;
    }
    Sound.craft();
    vibrate(12);
    app.dirty = true;
    renderAll();
    updateLive(now);
    toast("丹成 · " + res.name + "，已服下第 " + fmtInt(res.count) + " 枚");
    announce("已炼成并服下" + res.name + "，共 " + res.count + " 枚。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doCraftBreakPill(button) {
    var key = button.getAttribute("data-key");
    var now = Date.now();
    var res = Game.craftBreakPill(app.state, key, now);
    if (!res.ok) {
      if (res.reason === "herbs") toast("青元草不足，且待灵田收成");
      else if (res.reason === "qi") toast("灵气不足，且再吐纳片刻");
      else if (res.reason === "have") toast("破境丹已炼成，只待修为盈满");
      return;
    }
    Sound.craft();
    vibrate(14);
    app.dirty = true;
    renderAll();
    updateLive(now);
    toast("丹成 · " + res.name + "，已收入行囊");
    announce(res.name + "已炼成，待破境时服用。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doStartTravel(button) {
    var id = button.getAttribute("data-travel-id");
    var now = Date.now();
    var res = Game.startTravel(app.state, id, now);
    if (!res.ok) {
      if (res.reason === "claimFirst") toast("先收取已归的行囊，再启新程");
      else if (res.reason === "busy") toast("行囊未归，且赏眼前山水");
      else if (res.reason === "locked") toast("境界未至，山门尚未为你而开");
      return;
    }
    Sound.travelStart();
    vibrate(10);
    app.dirty = true;
    var dest = null;
    for (var i = 0; i < E.TRAVELS.length; i++) if (E.TRAVELS[i].id === id) dest = E.TRAVELS[i];
    renderAll();
    updateLive(now);
    toast("已启程 · " + (dest ? dest.name : "云游"));
    announce("已启程前往" + (dest ? dest.name : "云游") + "。");
    if (Date.now() - app.lastSave > 4500) writeSave();
  }

  function doClaimTravel() {
    var now = Date.now();
    var res = Game.claimTravel(app.state, now);
    if (!res.ok) {
      if (res.reason === "traveling") toast("尚未归来 · 尚有 " + fmtDuration(res.remainingSeconds));
      else toast("庐中无事，且看云起");
      return;
    }
    Sound.travelBack();
    vibrate(18);
    app.dirty = true;
    renderAll();
    updateLive(now);
    writeSave();
    openTravelModal(res);
    announce("云游归来，收得青元草 " + res.herbs + " 株。" + (res.isNew ? "新录见闻：" + res.note.title : ""));
  }

  function handleAction(action, element, event) {
    switch (action) {
      case "tap": doTap(element, event); break;
      case "breakthrough": doBreakthrough(); break;
      case "buy-upgrade": doBuyUpgrade(element); break;
      case "tend-garden": doTendGarden(); break;
      case "upgrade-garden": doUpgradeGarden(); break;
      case "craft-pill": doCraftPill(element); break;
      case "craft-break-pill": doCraftBreakPill(element); break;
      case "start-travel": doStartTravel(element); break;
      case "claim-travel": doClaimTravel(); break;
      case "switch-tab": switchTab(element.getAttribute("data-tab"), false); break;
      case "dismiss-guide": Game.dismissGuide(app.state); app.dirty = true; updateLive(Date.now()); break;
      case "open-settings": if (!app.modalOpen) openSettingsModal(); break;
      case "close-modal": closeModal(); break;
      case "toggle-sound": toggleSound(); break;
      case "setting-sound": toggleSetting("sound"); break;
      case "setting-haptic": toggleSetting("haptic"); break;
      case "reset-save": resetSaveFlow(element); break;
      case "choose-origin-trait": chooseOriginTrait(element); break;
      case "origin-attr": adjustOriginAttr(element); break;
      case "confirm-origin": doConfirmOrigin(); break;
      case "allocate-attr": doAllocateAttr(element); break;
      case "adventure-mode": setAdventureMode(element.getAttribute("data-mode")); break;
      case "cave-mode": setCaveMode(element.getAttribute("data-mode")); break;
      case "resume-cultivation": doResumeCultivation(); break;
      case "forge-artifact": doForgeArtifact(element); break;
      case "sect-tab": setSectTab(element.getAttribute("data-tab")); break;
      case "explore-adventure": doExploreAdventure(element.getAttribute("data-chapter")); break;
      case "fight-adventure": doFightAdventure(element); break;
      case "flee-adventure": doFleeAdventure(element); break;
      case "train-location": doTrainLocation(element); break;
      case "seek-location": doSeekLocation(element); break;
      case "build-formation": doBuildFormation(element); break;
      case "accept-task": doAcceptTask(element); break;
      case "claim-task": doClaimTask(element); break;
      case "exchange-treasure": doExchangeTreasure(element); break;
      case "open-sect": openSectIntro(element.getAttribute("data-tier")); break;
      case "start-sect": doStartSectBattle(element.getAttribute("data-tier")); break;
    case "open-profile": switchTab("character", true); break;
      case "panel-tab": setPanelTab(element.getAttribute("data-tab")); break;
      case "toggle-art": doToggleArt(element); break;
      case "toggle-treasure": doToggleTreasure(element); break;
      default: break;
    }
  }

  /* ---------- 时间推进与事件 ---------- */
  function tick() {
    if (!app.state) return;
    var now = Date.now();
    var res = Game.sync(app.state, now);
    app.now = now;
    if (res.offline) {
      if (app.modalOpen) app.pendingOffline = res.offline;
      else openOfflineModal(res.offline);
    }
    updateLive(now);
    if (app.dirty && now - app.lastSave > 5000) writeSave();
  }

  function onKeyDown(event) {
    if (!app.modalOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key === "Tab") {
      var list = modalFocusable();
      if (!list.length) { event.preventDefault(); return; }
      var first = list[0];
      var last = list[list.length - 1];
      var active = document.activeElement;
      if (event.shiftKey && (active === first || !$("#modalRoot").contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !$("#modalRoot").contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      var target = event.target;
      if (target && target.classList && target.classList.contains("modal-backdrop")) {
        closeModal();
        return;
      }
      var element = target && target.closest ? target.closest("[data-action]") : null;
      if (!element) return;
      handleAction(element.getAttribute("data-action"), element, event);
    });
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        stopQiFlow();
        writeSave();
      } else {
        tick();
        startQiFlow();
      }
    });
    window.addEventListener("pagehide", writeSave);
    window.addEventListener("beforeunload", writeSave);
  }

  function boot() {
    var now = Date.now();
    app.state = Game.load(readSave(), now);
    var initial = Game.sync(app.state, now);
    app.now = now;
    bindEvents();
    renderAll();
    updateLive(now);
    initHeroQi();
    switchTab("practice", false);
    writeSave();
    window.setInterval(tick, 250);
    if (initial.offline) {
      openOfflineModal(initial.offline);
    } else if (!app.state.traits.chosen) {
      openOriginModal(true);
    }
    document.documentElement.setAttribute("data-ready", "true");
  }

  window.handleAndroidBack = function () {
    if (app.modalOpen) {
      closeModal();
      return true;
    }
    if (app.tab !== "practice") {
      switchTab("practice", true);
      return true;
    }
    writeSave();
    return false;
  };
  window.YunxiuApp = {
    version: APP_VERSION,
    saveNow: writeSave,
    refresh: tick,
    getTab: function () { return app.tab; }
  };

  boot();
})();
