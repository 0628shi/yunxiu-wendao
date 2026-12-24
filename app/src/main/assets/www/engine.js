/*
 * 云岫问道 · 游戏核心
 * 纯 JavaScript、无 DOM 依赖。浏览器里挂到 window.YunxiuEngine，Node 里可 require。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.YunxiuEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = 1;
  var PLOT_COUNT = 3;
  var GARDEN_MAX_LEVEL = 12;
  var OFFLINE_MIN_SECONDS = 90;
  var TURTLE_MAX_LEVEL = 15;
  var JOURNAL_LIMIT = 48;
  var MAX_NUMBER = Number.MAX_SAFE_INTEGER;

  // 每次破境所需的修为。数值刻意拉长：小境界约 2.2 倍增长，大境界前需炼丹。
  var REALMS = [
    { name: "炼气一层", chapter: "炼气", threshold: 24, quote: "气入丹田，如春溪初醒。" },
    { name: "炼气二层", chapter: "炼气", threshold: 72, quote: "经脉渐通，松风皆成呼吸。" },
    { name: "炼气三层", chapter: "炼气", threshold: 200, quote: "灵气周流，草木亦识君名。" },
    { name: "炼气四层", chapter: "炼气", threshold: 520, quote: "气行小周天，寒暑不侵。" },
    { name: "炼气五层", chapter: "炼气", threshold: 1300, quote: "内视见微光，心境渐澄明。" },
    { name: "炼气六层", chapter: "炼气", threshold: 3200, quote: "一呼一吸，皆与山岚相和。" },
    { name: "炼气七层", chapter: "炼气", threshold: 7800, quote: "气满窍穴，耳畔似闻鹤唳。" },
    { name: "炼气八层", chapter: "炼气", threshold: 19000, quote: "灵台清明，万事过眼如云。" },
    { name: "炼气九层", chapter: "炼气", threshold: 46000, quote: "炼气圆满，只待一粒筑基丹。" },
    { name: "筑基初期", chapter: "筑基", threshold: 110000, quote: "道基初筑，从此脱去凡胎。" },
    { name: "筑基中期", chapter: "筑基", threshold: 260000, quote: "神庭稳固，灵气如江河归海。" },
    { name: "筑基后期", chapter: "筑基", threshold: 620000, quote: "道基圆融，丹田里一点金光将生。" },
    { name: "金丹初期", chapter: "金丹", threshold: 1450000, quote: "一粒金丹吞入腹，我命由我不由天。" },
    { name: "金丹中期", chapter: "金丹", threshold: 3400000, quote: "丹光照彻百脉，山水皆在方寸间。" },
    { name: "金丹后期", chapter: "金丹", threshold: 8000000, quote: "丹满无瑕，只候结婴之机。" },
    { name: "元婴初期", chapter: "元婴", threshold: 19000000, quote: "婴成出窍，一念可游千里。" },
    { name: "元婴中期", chapter: "元婴", threshold: 44000000, quote: "神与气合，风雨不惊其心。" },
    { name: "元婴后期", chapter: "元婴", threshold: 102000000, quote: "元婴圆满，只待天门一叩。" },
    { name: "化神初期", chapter: "化神", threshold: 0, quote: "神念通玄，此界已见尽头，大道方始。" }
  ];
  REALMS.forEach(function (realm, index) { realm.index = index; });

  var UPGRADES = {
    breathing: {
      key: "breathing", order: 1, indexLabel: "壹", name: "吐纳诀",
      baseCost: 12, costGrowth: 1.58, unlockStage: 0, maxLevel: 0,
      flavor: "一呼一吸，引气归元。",
      effectLabel: "每次吐纳所得灵气"
    },
    array: {
      key: "array", order: 2, indexLabel: "贰", name: "聚灵阵",
      baseCost: 20, costGrowth: 1.66, unlockStage: 0, maxLevel: 0,
      flavor: "引山间地脉，令灵气自行周天。",
      effectLabel: "灵气自行汇聚"
    },
    marrow: {
      key: "marrow", order: 3, indexLabel: "叁", name: "洗髓经",
      baseCost: 72, costGrowth: 1.82, unlockStage: 1, maxLevel: 0,
      flavor: "涤荡经脉，令所悟更明。",
      effectLabel: "修为获取"
    },
    turtle: {
      key: "turtle", order: 4, indexLabel: "肆", name: "龟息术",
      baseCost: 160, costGrowth: 1.86, unlockStage: 2, maxLevel: TURTLE_MAX_LEVEL,
      flavor: "闭目藏息，虽离山亦可行功。",
      effectLabel: "闭关所得"
    }
  };
  var UPGRADE_KEYS = ["breathing", "array", "marrow", "turtle"];

  var PILL_RECIPES = {
    qi: {
      id: "qi", name: "聚气丹", bonusLabel: "灵气产出 +2% / 枚",
      flavor: "三月炉火，一息凝香。炼成即服，药力永久留存。"
    },
    insight: {
      id: "insight", name: "洗髓丹", bonusLabel: "修为获取 +2% / 枚",
      flavor: "药性温和，涤去浊气。炼成即服，药力永久留存。"
    }
  };
  var PILL_KEYS = ["qi", "insight"];
  var PILL_QI_BONUS = 0.02;
  var PILL_INSIGHT_BONUS = 0.02;
  var BREAKTHROUGH_UNLOCK_STAGE = 2;

  var BREAK_PILL_ORDER = ["zhuji", "jiejin", "huaying", "huashen"];
  var BREAK_PILLS = {
    zhuji: {
      key: "zhuji", name: "筑基丹", fromStage: 8, targetStage: 9,
      herbs: 15, qi: 3500, flavor: "炼气九层破境时服用。道基一立，方见长生门径。"
    },
    jiejin: {
      key: "jiejin", name: "结金丹", fromStage: 11, targetStage: 12,
      herbs: 30, qi: 90000, flavor: "筑基后期破境时服用。一点金性，凝作丹田明珠。"
    },
    huaying: {
      key: "huaying", name: "化婴丹", fromStage: 14, targetStage: 15,
      herbs: 48, qi: 2400000, flavor: "金丹后期破境时服用。破丹成婴，神意自此有形。"
    },
    huashen: {
      key: "huashen", name: "化神丹", fromStage: 17, targetStage: 18,
      herbs: 72, qi: 60000000, flavor: "元婴后期破境时服用。神念化虚，可叩天门。"
    }
  };
  var BREAK_PILL_BY_STAGE = {};
  BREAK_PILL_ORDER.forEach(function (key) { BREAK_PILL_BY_STAGE[BREAK_PILLS[key].fromStage] = key; });

  var TRAVELS = [
    {
      id: "shandong", name: "青岚山麓", unlockStage: 2, durationSeconds: 300,
      herbs: 2, qiSeconds: 180, verse: "松间拾径，听一涧清泉。",
      notes: [
        { title: "松下问童", text: "石径尽处，一株老松斜倚青崖。树下童子煮茶，只说师父入云采药去了，归期不问。你坐了片刻，袖中落满松针。" },
        { title: "听泉", text: "山泉自石罅间流出，泠泠如琴。你循声而上，见一尾青鱼在浅潭里打了个转，搅碎半轮云影，又缓缓游远。" },
        { title: "古碑", text: "荒草间半埋着一块残碑，字迹已被风雨磨平，只余一个「静」字尚可辨认。你拂去苔痕，向碑一揖，不求甚解。" },
        { title: "归鹤", text: "薄暮时，一只白鹤落在竹梢，偏头看你。你屏息不动，它便也歇下，直到晚钟传来，才振翅没入青霭。" }
      ]
    },
    {
      id: "gudu", name: "落霞古渡", unlockStage: 5, durationSeconds: 720,
      herbs: 5, qiSeconds: 360, verse: "一江晚照，载半船烟水。",
      notes: [
        { title: "渡口无人", text: "旧木船系在柳根，船板落了薄薄一层晚霞。艄公不在，只有水面一遍遍把归鸟的影子送向对岸。" },
        { title: "渔火", text: "天将暗时，远处亮起三两渔火。你听见有人隔水唱起古老的调子，词句听不真切，却让心里忽然安静下来。" },
        { title: "残桥", text: "一座石桥断在河心，桥头野菊开得正好。你在桥边拾到一枚旧铜钱，上有模糊云纹，便把它系在行囊上。" },
        { title: "晚钟", text: "对岸山寺的钟声荡过江面，惊起一行白鹭。你数到第一百零八声，云层恰好裂开一道金光。" }
      ]
    },
    {
      id: "yunmeng", name: "云梦泽", unlockStage: 9, durationSeconds: 1500,
      herbs: 10, qiSeconds: 720, verse: "芦花如雪，天地共一白。",
      notes: [
        { title: "芦花如雪", text: "一川芦花白到天际，风过时像有千万人低语。你独自走了很久，回头看时，来路已隐没在雪色里。" },
        { title: "水镜", text: "泽心平静无波，倒映着整片青天。一只蜻蜓点破水镜，涟漪一圈圈散开，云却没有碎——你忽然明白，有些东西不必握在手里。" },
        { title: "泽畔药翁", text: "一位采药老翁在泽畔歇脚，与你分食了半块麦饼。他说泽西湿地青元草最盛，临走只肯送你一句：「慢些走，药才有力气长。」" },
        { title: "月出", text: "夜色初临时，月亮从苇丛后升起，水泽便亮成一片银。远处有舟子收了网，哼着不知名的歌，慢慢摇进梦里。" }
      ]
    },
    {
      id: "guixu", name: "归墟海眼", unlockStage: 12, durationSeconds: 2700,
      herbs: 20, qiSeconds: 1200, verse: "潮生潮落，问海天尽头。",
      notes: [
        { title: "潮声", text: "海潮自极远处层层涌来，声如古寺晨钟。你在礁石上坐到潮退，才发觉衣襟已被咸雾打湿，而心头澄明如洗。" },
        { title: "石上青苔", text: "海眼边的黑色礁石上，生着一层从未见过的青色苔藓。你轻轻抚过，它竟泛起星屑般微光，转瞬又归于沉寂。" },
        { title: "旧舟", text: "一艘朽坏的木舟搁浅在沙滩上，桅杆还缠着半截褪色的红绳。你顺着绳结望向海平线，那里正有一线金乌初升。" },
        { title: "海市", text: "日暮时，海上浮起一座若隐若现的城郭，楼上有人凭栏远望。你朝那身影遥遥一礼，再抬头时，只剩白浪与归风。" }
      ]
    }
  ];
  var TRAVEL_BY_ID = {};
  TRAVELS.forEach(function (travel) { TRAVEL_BY_ID[travel.id] = travel; });

  function nowMs(value) {
    return typeof value === "number" && isFinite(value) ? value : Date.now();
  }

  function num(value, fallback) {
    return typeof value === "number" && isFinite(value) ? value : (fallback || 0);
  }

  function int(value, fallback, min, max) {
    var n = Math.floor(num(value, fallback));
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function safeCost(value) {
    if (!isFinite(value) || value > MAX_NUMBER) return Infinity;
    return Math.ceil(value);
  }

  function emptyPlot() {
    return { plantedAt: null, readyAt: null };
  }

  function createState(now) {
    now = nowMs(now);
    var state = {
      version: VERSION,
      createdAt: now,
      lastTick: now,
      realm: 0,
      qi: 0,
      cultivation: 0,
      totalQi: 0,
      totalCultivation: 0,
      taps: 0,
      breakthroughs: 0,
      upgrades: { breathing: 0, array: 0, marrow: 0, turtle: 0 },
      herbs: 0,
      garden: {
        level: 0,
        harvests: 0,
        plots: [emptyPlot(), emptyPlot(), emptyPlot()]
      },
      pills: {
        qi: 0,
        insight: 0,
        breakthrough: { zhuji: 0, jiejin: 0, huaying: 0, huashen: 0 }
      },
      travel: {
        active: null,
        trips: 0,
        discovered: { shandong: 0, gudu: 0, yunmeng: 0, guixu: 0 }
      },
      journal: [],
      flags: {},
      settings: { sound: true, haptic: true }
    };
    addJournal(state, "origin", "初入青岚",
      "竹隐小庐前松风一阵，你合目静坐，听见第一缕灵气入息。", now);
    return state;
  }

  function normalize(raw, now) {
    now = nowMs(now);
    if (typeof raw === "string") {
      try { raw = JSON.parse(raw); } catch (err) { raw = null; }
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createState(now);

    var state = createState(now);
    state.createdAt = num(raw.createdAt, now) > 0 ? Math.min(num(raw.createdAt, now), now) : now;
    state.lastTick = Math.min(num(raw.lastTick, now), now);
    state.lastTick = Math.max(state.lastTick, 0);
    state.realm = int(raw.realm, 0, 0, REALMS.length - 1);
    state.qi = clamp(num(raw.qi, 0), 0, MAX_NUMBER);
    state.cultivation = clamp(num(raw.cultivation, 0), 0, MAX_NUMBER);
    state.totalQi = clamp(num(raw.totalQi, state.qi), 0, MAX_NUMBER);
    state.totalCultivation = clamp(num(raw.totalCultivation, state.cultivation), 0, MAX_NUMBER);
    state.taps = int(raw.taps, 0, 0, MAX_NUMBER);
    state.breakthroughs = int(raw.breakthroughs, 0, 0, REALMS.length);
    state.herbs = int(raw.herbs, 0, 0, MAX_NUMBER);

    var up = raw.upgrades && typeof raw.upgrades === "object" ? raw.upgrades : {};
    UPGRADE_KEYS.forEach(function (key) {
      var max = UPGRADES[key].maxLevel || 100000;
      state.upgrades[key] = int(up[key], 0, 0, max);
    });

    var garden = raw.garden && typeof raw.garden === "object" ? raw.garden : {};
    state.garden.level = int(garden.level, 0, 0, GARDEN_MAX_LEVEL);
    state.garden.harvests = int(garden.harvests, 0, 0, MAX_NUMBER);
    if (Array.isArray(garden.plots)) {
      for (var p = 0; p < PLOT_COUNT; p++) {
        var plot = garden.plots[p];
        if (plot && typeof plot === "object" && isFinite(plot.plantedAt) && isFinite(plot.readyAt) &&
            plot.plantedAt > 0 && plot.readyAt > plot.plantedAt) {
          state.garden.plots[p] = { plantedAt: plot.plantedAt, readyAt: plot.readyAt };
        }
      }
    }

    var pills = raw.pills && typeof raw.pills === "object" ? raw.pills : {};
    state.pills.qi = int(pills.qi, 0, 0, 100000);
    state.pills.insight = int(pills.insight, 0, 0, 100000);
    var bp = pills.breakthrough && typeof pills.breakthrough === "object" ? pills.breakthrough : {};
    BREAK_PILL_ORDER.forEach(function (key) {
      state.pills.breakthrough[key] = int(bp[key], 0, 0, 99);
    });

    var travel = raw.travel && typeof raw.travel === "object" ? raw.travel : {};
    state.travel.trips = int(travel.trips, 0, 0, MAX_NUMBER);
    var discovered = travel.discovered && typeof travel.discovered === "object" ? travel.discovered : {};
    TRAVELS.forEach(function (dest) {
      state.travel.discovered[dest.id] = int(discovered[dest.id], 0, 0, dest.notes.length);
    });
    if (travel.active && typeof travel.active === "object" &&
        TRAVEL_BY_ID[travel.active.id] && isFinite(travel.active.startedAt) &&
        isFinite(travel.active.endsAt) && travel.active.endsAt > travel.active.startedAt) {
      state.travel.active = {
        id: travel.active.id,
        startedAt: travel.active.startedAt,
        endsAt: travel.active.endsAt
      };
    }

    if (Array.isArray(raw.journal)) {
      state.journal = raw.journal.filter(function (entry) {
        return entry && typeof entry === "object" && typeof entry.title === "string" &&
          typeof entry.text === "string" && isFinite(entry.at);
      }).slice(0, JOURNAL_LIMIT).map(function (entry) {
        return {
          type: typeof entry.type === "string" ? entry.type.slice(0, 24) : "note",
          kicker: typeof entry.kicker === "string" ? entry.kicker.slice(0, 24) : "",
          title: entry.title.slice(0, 40),
          text: entry.text.slice(0, 400),
          at: num(entry.at, now)
        };
      });
    }
    if (!state.journal.length) {
      addJournal(state, "origin", "初入青岚", "竹隐小庐前松风一阵，你合目静坐，听见第一缕灵气入息。", state.createdAt);
    }

    var flags = raw.flags && typeof raw.flags === "object" ? raw.flags : {};
    Object.keys(flags).slice(0, 100).forEach(function (key) {
      if (/^[a-zA-Z0-9_]{1,48}$/.test(key) && typeof flags[key] === "boolean") state.flags[key] = flags[key];
    });
    var settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
    state.settings.sound = typeof settings.sound === "boolean" ? settings.sound : true;
    state.settings.haptic = typeof settings.haptic === "boolean" ? settings.haptic : true;

    // 若旧存档中的修为已超过当下境界需求，截在上限，避免「读数越限却点不了破境」。
    var req = getRequirement(state);
    if (isFinite(req) && state.cultivation > req) state.cultivation = req;
    return state;
  }

  function addJournal(state, type, title, text, at, kicker) {
    state.journal.unshift({
      type: type || "note",
      kicker: kicker || "",
      title: String(title || "").slice(0, 40),
      text: String(text || "").slice(0, 400),
      at: num(at, Date.now())
    });
    if (state.journal.length > JOURNAL_LIMIT) state.journal.length = JOURNAL_LIMIT;
  }

  function getRealm(state) {
    return REALMS[clamp(state.realm, 0, REALMS.length - 1)];
  }

  function getRequirement(state) {
    if (state.realm >= REALMS.length - 1) return Infinity;
    return REALMS[state.realm].threshold;
  }

  function getNextRealm(state) {
    if (state.realm >= REALMS.length - 1) return null;
    return REALMS[state.realm + 1];
  }

  function getUpgradeCost(state, key) {
    var def = UPGRADES[key];
    if (!def) return Infinity;
    var level = state.upgrades[key] || 0;
    if (def.maxLevel && level >= def.maxLevel) return Infinity;
    return safeCost(def.baseCost * Math.pow(def.costGrowth, level));
  }

  function getGardenStats(state) {
    var level = state.garden.level;
    var growSeconds = Math.max(45, Math.round(120 * Math.pow(0.92, level)));
    var yieldPerPlot = 2 + Math.floor(level / 3);
    var nextLevel = level + 1;
    var maxed = level >= GARDEN_MAX_LEVEL;
    return {
      level: level,
      maxLevel: GARDEN_MAX_LEVEL,
      growSeconds: growSeconds,
      growMs: growSeconds * 1000,
      yieldPerPlot: yieldPerPlot,
      nextGrowSeconds: maxed ? growSeconds : Math.max(45, Math.round(120 * Math.pow(0.92, nextLevel))),
      nextYieldPerPlot: maxed ? yieldPerPlot : 2 + Math.floor(nextLevel / 3),
      upgradeCost: maxed ? Infinity : Math.ceil(4 * Math.pow(1.68, level)),
      maxed: maxed
    };
  }

  function getPillCost(state, id) {
    if (id === "qi") {
      var qCount = state.pills.qi;
      return {
        herbs: safeCost(3 * Math.pow(1.22, qCount)),
        qi: safeCost(45 * Math.pow(1.30, qCount))
      };
    }
    if (id === "insight") {
      var iCount = state.pills.insight;
      return {
        herbs: safeCost(3 * Math.pow(1.25, iCount)),
        qi: safeCost(90 * Math.pow(1.34, iCount))
      };
    }
    return { herbs: Infinity, qi: Infinity };
  }

  function getEffects(state) {
    var realm = state.realm;
    var up = state.upgrades;
    var qiPillMult = 1 + PILL_QI_BONUS * state.pills.qi;
    var insightPillMult = 1 + PILL_INSIGHT_BONUS * state.pills.insight;
    var marrowMult = 1 + 0.02 * up.marrow;
    var realmQiMult = Math.pow(1.26, realm);
    var tapQiBase = 1 + 0.65 * up.breathing;
    var arrayBase = 0.15 + 0.26 * up.array;
    var tapQi = tapQiBase * realmQiMult * qiPillMult;
    var qiPerSec = arrayBase * realmQiMult * qiPillMult;
    var insightBase = (0.07 + 0.02 * realm) * Math.pow(1.115, realm);
    var cultivationPerSec = (insightBase + qiPerSec * 0.055) * marrowMult * insightPillMult;
    var tapCultivation = 0.42 * Math.sqrt(tapQi) * marrowMult * insightPillMult;
    var turtle = up.turtle;
    var offlineCapSeconds = (4 + turtle) * 3600;
    var offlineEfficiency = Math.min(0.95, 0.50 + 0.03 * turtle);
    return {
      tapQi: tapQi,
      qiPerSec: qiPerSec,
      tapCultivation: tapCultivation,
      cultivationPerSec: cultivationPerSec,
      realmQiMult: realmQiMult,
      qiPillMult: qiPillMult,
      insightPillMult: insightPillMult,
      marrowMult: marrowMult,
      offlineCapSeconds: offlineCapSeconds,
      offlineEfficiency: offlineEfficiency
    };
  }

  function getUpgradeInfo(state, key) {
    var def = UPGRADES[key];
    var level = state.upgrades[key] || 0;
    var cost = getUpgradeCost(state, key);
    var maxed = !!def.maxLevel && level >= def.maxLevel;
    var unlocked = state.realm >= def.unlockStage;
    return {
      key: key,
      name: def.name,
      level: level,
      unlocked: unlocked,
      maxed: maxed,
      cost: cost,
      affordable: unlocked && !maxed && state.qi >= cost
    };
  }

  function getBreakPill(state) {
    var key = BREAK_PILL_BY_STAGE[state.realm];
    return key ? BREAK_PILLS[key] : null;
  }

  function getBreakthroughStatus(state) {
    var req = getRequirement(state);
    if (!isFinite(req)) {
      return { ok: false, reason: "max", req: Infinity, pill: null, hasPill: true };
    }
    var pill = getBreakPill(state);
    var hasPill = !pill || state.pills.breakthrough[pill.key] > 0;
    if (state.cultivation < req) {
      return { ok: false, reason: "cultivation", req: req, pill: pill, hasPill: hasPill };
    }
    if (!hasPill) {
      return { ok: false, reason: "pill", req: req, pill: pill, hasPill: false };
    }
    return { ok: true, reason: null, req: req, pill: pill, hasPill: true };
  }

  function getTravelState(state, now, travelId) {
    now = nowMs(now);
    var active = state.travel.active;
    var activeDest = active ? TRAVEL_BY_ID[active.id] : null;
    var remainingMs = active ? Math.max(0, active.endsAt - now) : 0;
    var result = {
      active: active,
      destination: activeDest,
      remainingMs: remainingMs,
      remainingSeconds: Math.ceil(remainingMs / 1000),
      ready: !!active && now >= active.endsAt,
      progress: active ? clamp((now - active.startedAt) / (active.endsAt - active.startedAt), 0, 1) : 0
    };
    if (travelId) {
      var dest = TRAVEL_BY_ID[travelId];
      result.destinationById = dest || null;
      result.unlocked = !!dest && state.realm >= dest.unlockStage;
      result.discovered = dest ? state.travel.discovered[dest.id] : 0;
      result.totalNotes = dest ? dest.notes.length : 0;
      result.currentTrip = !!active && active.id === travelId;
    }
    return result;
  }

  function getPlayerTitle() {
    return "无名散修";
  }

  // 时间推进。离线超过 90 秒按「龟息术」结算，修为止于当前境界上限。
  function sync(state, now) {
    now = nowMs(now);
    var dt = (now - state.lastTick) / 1000;
    if (!(dt > 0)) {
      // 设备时间被往回调时，从当前时刻重新起算，避免修为被“卡”在未来。
      state.lastTick = now;
      return { offline: null, qi: 0, cultivation: 0 };
    }
    state.lastTick = now;
    var offline = dt >= OFFLINE_MIN_SECONDS;
    var effects = getEffects(state);
    var capSeconds = effects.offlineCapSeconds;
    var efficiency = offline ? effects.offlineEfficiency : 1;
    var appliedSeconds = offline ? Math.min(dt, capSeconds) : dt;
    var qiGain = effects.qiPerSec * appliedSeconds * efficiency;
    var req = getRequirement(state);
    var remainingCultivation = isFinite(req) ? Math.max(0, req - state.cultivation) : Infinity;
    var cultivationGain = Math.min(remainingCultivation, effects.cultivationPerSec * appliedSeconds * efficiency);
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.cultivation = Math.min(MAX_NUMBER, state.cultivation + cultivationGain);
    state.totalCultivation = Math.min(MAX_NUMBER, state.totalCultivation + cultivationGain);

    var summary = null;
    if (offline && appliedSeconds > 0) {
      var readyPlots = 0;
      for (var i = 0; i < state.garden.plots.length; i++) {
        var plot = state.garden.plots[i];
        if (plot.plantedAt && now >= plot.readyAt) readyPlots++;
      }
      summary = {
        awaySeconds: dt,
        appliedSeconds: appliedSeconds,
        capSeconds: capSeconds,
        capped: dt > capSeconds,
        efficiency: efficiency,
        qi: qiGain,
        cultivation: cultivationGain,
        readyPlots: readyPlots,
        travelReady: !!state.travel.active && now >= state.travel.active.endsAt
      };
    }
    return { offline: summary, qi: qiGain, cultivation: cultivationGain };
  }

  function tap(state, now) {
    now = nowMs(now);
    var time = sync(state, now);
    var effects = getEffects(state);
    var req = getRequirement(state);
    var remaining = isFinite(req) ? Math.max(0, req - state.cultivation) : Infinity;
    var qiGain = effects.tapQi;
    var cultivationGain = Math.min(remaining, effects.tapCultivation);
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.cultivation = Math.min(MAX_NUMBER, state.cultivation + cultivationGain);
    state.totalCultivation = Math.min(MAX_NUMBER, state.totalCultivation + cultivationGain);
    state.taps += 1;
    state.lastTick = now;
    return {
      ok: true,
      qi: qiGain,
      cultivation: cultivationGain,
      capped: cultivationGain < effects.tapCultivation,
      offline: time.offline
    };
  }

  function buyUpgrade(state, key, now) {
    now = nowMs(now);
    sync(state, now);
    var def = UPGRADES[key];
    if (!def) return { ok: false, reason: "unknown" };
    if (state.realm < def.unlockStage) return { ok: false, reason: "locked", unlockStage: def.unlockStage };
    var info = getUpgradeInfo(state, key);
    if (info.maxed) return { ok: false, reason: "max" };
    if (state.qi < info.cost) return { ok: false, reason: "qi", cost: info.cost };
    state.qi -= info.cost;
    state.upgrades[key] += 1;
    return { ok: true, key: key, cost: info.cost, level: state.upgrades[key], name: def.name };
  }

  function buyGardenUpgrade(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", unlockStage: 1 };
    var stats = getGardenStats(state);
    if (stats.maxed) return { ok: false, reason: "max" };
    if (state.herbs < stats.upgradeCost) return { ok: false, reason: "herbs", cost: stats.upgradeCost };
    state.herbs -= stats.upgradeCost;
    state.garden.level += 1;
    return { ok: true, level: state.garden.level, cost: stats.upgradeCost };
  }

  function plotIsReady(plot, now) {
    return !!plot.plantedAt && now >= plot.readyAt;
  }

  function harvestGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", harvested: 0, herbs: 0, planted: 0 };
    var stats = getGardenStats(state);
    var harvested = 0;
    for (var i = 0; i < state.garden.plots.length; i++) {
      var plot = state.garden.plots[i];
      if (plotIsReady(plot, now)) {
        harvested++;
        state.garden.plots[i] = emptyPlot();
      }
    }
    if (harvested > 0) {
      var gained = harvested * stats.yieldPerPlot;
      state.herbs = Math.min(MAX_NUMBER, state.herbs + gained);
      state.garden.harvests += harvested;
      if (!state.flags.firstHarvest) {
        state.flags.firstHarvest = true;
        addJournal(state, "garden", "初收灵草",
          "三畦青元草沾着晨露入篓。药翁说过：慢些长，药才有力气。", now, "洞府");
      }
      return { ok: true, harvested: harvested, herbs: gained, planted: 0 };
    }
    return { ok: true, harvested: 0, herbs: 0, planted: 0 };
  }

  function plantGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", planted: 0, harvested: 0, herbs: 0 };
    var stats = getGardenStats(state);
    var planted = 0;
    for (var i = 0; i < state.garden.plots.length; i++) {
      if (!state.garden.plots[i].plantedAt) {
        state.garden.plots[i] = { plantedAt: now, readyAt: now + stats.growMs };
        planted++;
      }
    }
    return { ok: true, planted: planted, harvested: 0, herbs: 0 };
  }

  function tendGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", planted: 0, harvested: 0, herbs: 0 };
    var harvest = harvestGarden(state, now);
    var plant = plantGarden(state, now);
    return {
      ok: true,
      harvested: harvest.harvested,
      herbs: harvest.herbs,
      planted: plant.planted
    };
  }

  function craftPill(state, id, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < BREAKTHROUGH_UNLOCK_STAGE) {
      return { ok: false, reason: "locked", unlockStage: BREAKTHROUGH_UNLOCK_STAGE };
    }
    if (PILL_KEYS.indexOf(id) < 0) return { ok: false, reason: "unknown" };
    var cost = getPillCost(state, id);
    if (state.pills[id] >= 100000) return { ok: false, reason: "max" };
    if (!isFinite(cost.qi) || state.qi < cost.qi) return { ok: false, reason: "qi", cost: cost };
    if (state.herbs < cost.herbs) return { ok: false, reason: "herbs", cost: cost };
    state.qi -= cost.qi;
    state.herbs -= cost.herbs;
    state.pills[id] += 1;
    var flagKey = id === "qi" ? "firstQiPill" : "firstInsightPill";
    if (!state.flags[flagKey]) {
      state.flags[flagKey] = true;
      addJournal(state, "pill", id === "qi" ? "初炼聚气丹" : "初炼洗髓丹",
        PILL_RECIPES[id].flavor, now, "丹房");
    }
    return {
      ok: true,
      id: id,
      name: PILL_RECIPES[id].name,
      count: state.pills[id],
      cost: cost
    };
  }

  function craftBreakPill(state, key, now) {
    now = nowMs(now);
    sync(state, now);
    var recipe = BREAK_PILLS[key];
    if (!recipe) return { ok: false, reason: "unknown" };
    if (state.realm < BREAKTHROUGH_UNLOCK_STAGE) return { ok: false, reason: "locked", unlockStage: BREAKTHROUGH_UNLOCK_STAGE };
    if (state.realm !== recipe.fromStage) return { ok: false, reason: "notNeeded", currentStage: state.realm };
    if (state.pills.breakthrough[key] >= 1) return { ok: false, reason: "have" };
    if (state.qi < recipe.qi) return { ok: false, reason: "qi", cost: { herbs: recipe.herbs, qi: recipe.qi } };
    if (state.herbs < recipe.herbs) return { ok: false, reason: "herbs", cost: { herbs: recipe.herbs, qi: recipe.qi } };
    state.qi -= recipe.qi;
    state.herbs -= recipe.herbs;
    state.pills.breakthrough[key] = 1;
    addJournal(state, "pill", "丹成 · " + recipe.name, recipe.flavor, now, "丹房");
    return { ok: true, key: key, name: recipe.name, count: 1 };
  }

  function breakthrough(state, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getBreakthroughStatus(state);
    if (!status.ok) {
      return {
        ok: false,
        reason: status.reason,
        req: status.req,
        pill: status.pill
      };
    }
    var from = REALMS[state.realm];
    var req = status.req;
    state.cultivation = Math.max(0, state.cultivation - req);
    if (status.pill) state.pills.breakthrough[status.pill.key] -= 1;
    state.realm += 1;
    state.breakthroughs += 1;
    var to = REALMS[state.realm];
    var final = state.realm === REALMS.length - 1;
    addJournal(state, "realm", "破境 · " + to.name, to.quote, now, final ? "大道初成" : "破境");
    state.lastTick = now;
    return {
      ok: true,
      from: from,
      realm: to,
      pillUsed: status.pill || null,
      final: final,
      nextThreshold: isFinite(getRequirement(state)) ? getRequirement(state) : null
    };
  }

  function startTravel(state, travelId, now) {
    now = nowMs(now);
    sync(state, now);
    var dest = TRAVEL_BY_ID[travelId];
    if (!dest) return { ok: false, reason: "unknown" };
    if (state.realm < dest.unlockStage) return { ok: false, reason: "locked", unlockStage: dest.unlockStage };
    if (state.travel.active) {
      var done = now >= state.travel.active.endsAt;
      return { ok: false, reason: done ? "claimFirst" : "busy", active: state.travel.active };
    }
    state.travel.active = {
      id: dest.id,
      startedAt: now,
      endsAt: now + dest.durationSeconds * 1000
    };
    return { ok: true, destinationId: dest.id, endsAt: state.travel.active.endsAt };
  }

  function claimTravel(state, now) {
    now = nowMs(now);
    sync(state, now);
    var active = state.travel.active;
    if (!active) return { ok: false, reason: "idle" };
    if (now < active.endsAt) {
      return { ok: false, reason: "traveling", remainingSeconds: Math.ceil((active.endsAt - now) / 1000) };
    }
    var dest = TRAVEL_BY_ID[active.id];
    var effects = getEffects(state);
    var qiGain = effects.qiPerSec * dest.qiSeconds;
    var herbsGain = dest.herbs;
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.herbs = Math.min(MAX_NUMBER, state.herbs + herbsGain);
    state.travel.trips += 1;
    var before = state.travel.discovered[dest.id];
    var isNew = before < dest.notes.length;
    var note = dest.notes[Math.min(before, dest.notes.length - 1)];
    if (isNew) {
      state.travel.discovered[dest.id] = before + 1;
      addJournal(state, "travel", "见闻 · " + note.title, note.text, now, dest.name);
      if (!state.flags.firstTravel) {
        state.flags.firstTravel = true;
      }
    }
    state.travel.active = null;
    return {
      ok: true,
      destinationId: dest.id,
      destinationName: dest.name,
      qi: qiGain,
      herbs: herbsGain,
      note: note,
      isNew: isNew,
      discovered: state.travel.discovered[dest.id],
      totalNotes: dest.notes.length
    };
  }

  function dismissGuide(state) {
    state.flags.guideDismissed = true;
  }

  function getStats(state) {
    return {
      day: Math.floor(Math.max(0, (state.lastTick - state.createdAt) / 86400000)) + 1,
      taps: state.taps,
      breakthroughs: state.breakthroughs,
      trips: state.travel.trips,
      pillsTaken: state.pills.qi + state.pills.insight,
      harvests: state.garden.harvests,
      herbs: state.herbs
    };
  }

  var Game = {
    createState: createState,
    load: normalize,
    normalize: normalize,
    addJournal: addJournal,
    getRealm: getRealm,
    getNextRealm: getNextRealm,
    getRequirement: getRequirement,
    getUpgradeCost: getUpgradeCost,
    getUpgradeInfo: getUpgradeInfo,
    getGardenStats: getGardenStats,
    getPillCost: getPillCost,
    getEffects: getEffects,
    getBreakPill: getBreakPill,
    getBreakthroughStatus: getBreakthroughStatus,
    getTravelState: getTravelState,
    getStats: getStats,
    getPlayerTitle: getPlayerTitle,
    sync: sync,
    tap: tap,
    buyUpgrade: buyUpgrade,
    buyGardenUpgrade: buyGardenUpgrade,
    harvestGarden: harvestGarden,
    plantGarden: plantGarden,
    tendGarden: tendGarden,
    craftPill: craftPill,
    craftBreakPill: craftBreakPill,
    breakthrough: breakthrough,
    startTravel: startTravel,
    claimTravel: claimTravel,
    dismissGuide: dismissGuide
  };

  return {
    VERSION: VERSION,
    REALMS: REALMS,
    UPGRADES: UPGRADES,
    UPGRADE_KEYS: UPGRADE_KEYS,
    PILL_RECIPES: PILL_RECIPES,
    PILL_KEYS: PILL_KEYS,
    PILL_QI_BONUS: PILL_QI_BONUS,
    PILL_INSIGHT_BONUS: PILL_INSIGHT_BONUS,
    BREAKTHROUGH_UNLOCK_STAGE: BREAKTHROUGH_UNLOCK_STAGE,
    BREAK_PILL_ORDER: BREAK_PILL_ORDER,
    BREAK_PILLS: BREAK_PILLS,
    TRAVELS: TRAVELS,
    PLOT_COUNT: PLOT_COUNT,
    GARDEN_MAX_LEVEL: GARDEN_MAX_LEVEL,
    OFFLINE_MIN_SECONDS: OFFLINE_MIN_SECONDS,
    TURTLE_MAX_LEVEL: TURTLE_MAX_LEVEL,
    JOURNAL_LIMIT: JOURNAL_LIMIT,
    Game: Game
  };
});
