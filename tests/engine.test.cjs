"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const {
  Game, REALMS, UPGRADES, UPGRADE_KEYS, PILL_KEYS, BREAK_PILLS,
  TRAVELS, GARDEN_MAX_LEVEL, JOURNAL_LIMIT, OFFLINE_MIN_SECONDS,
  FORMATION_MAX_LEVEL
} = engine;

const T0 = 1_800_000_000_000;
const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected}`);
const fresh = (extra) => Object.assign(Game.createState(T0), extra || {});

test("初始状态：炼气一层、零资源、一篇入门纪事", () => {
  const s = Game.createState(T0);
  assert.equal(s.version, engine.VERSION);
  assert.equal(s.realm, 0);
  assert.equal(Game.getRealm(s).name, "炼气一层");
  assert.equal(s.qi, 0);
  assert.equal(s.cultivation, 0);
  assert.equal(s.taps, 0);
  assert.equal(s.journal.length, 1);
  assert.equal(s.journal[0].title, "初入青岚");
  assert.deepEqual(s.upgrades, { breathing: 0, marrow: 0, turtle: 0, dayan: 0 });
  assert.deepEqual(s.formation, { level: 0 });
  assert.equal(s.stones, 0);
  assert.equal(s.sect.contribution, 0);
  assert.equal(s.sect.earnedContribution, 0);
  assert.equal(s.garden.plots.length, engine.PLOT_COUNT);
  assert.equal(s.travel.active, null);
  assert.equal(s.pills.qi, 0);
  assert.equal(s.pills.insight, 0);
  assert.equal(Game.getRequirement(s), 24);

  const e = Game.getEffects(s);
  close(e.tapQi, 1);
  close(e.qiPerSec, 0.15);
  close(e.tapCultivation, 0.42);
  close(e.cultivationPerSec, 0.07);
  close(e.cultivationSpeed, 1);
  assert.equal(e.offlineCapSeconds, 4 * 3600);
  assert.equal(e.offlineCapSeconds, 4 * 3600);
  close(e.offlineEfficiency, 0.5);
});

test("吐纳：同时获得灵气与修为，修为圆满后不再溢出", () => {
  const s = fresh();
  const before = Game.getEffects(s);
  const r = Game.tap(s, T0);
  assert.equal(r.ok, true);
  close(s.qi, before.tapQi, 1e-9);
  close(s.cultivation, before.tapCultivation, 1e-9);
  assert.equal(s.taps, 1);
  assert.equal(s.totalQi, s.qi);

  let capped = false;
  for (let i = 0; i < 80; i++) {
    const res = Game.tap(s, T0);
    if (res.capped) capped = true;
  }
  assert.equal(capped, true);
  close(s.cultivation, 24, 1e-9);
  assert.ok(s.qi > 50, "修为封顶后吐纳仍会得到灵气");
  assert.equal(Game.getBreakthroughStatus(s).ok, true);
});

test("行功：每秒被动获得灵气与修为，不产生离线结算", () => {
  const s = fresh();
  const e = Game.getEffects(s);
  const result = Game.sync(s, T0 + 10_000);
  assert.equal(result.offline, null);
  close(result.qi, e.qiPerSec * 10, 1e-9);
  close(result.cultivation, e.cultivationPerSec * 10, 1e-9);
  close(s.qi, e.qiPerSec * 10, 1e-9);
  assert.equal(s.lastTick, T0 + 10_000);
  assert.equal(Game.sync(s, T0 + 10_000).qi, 0, "同一时刻重复推进不应重复发奖");
});

test("离线：超过 90 秒按 50% 结算，修为止于当前境界上限", () => {
  const s = fresh();
  const result = Game.sync(s, T0 + 2 * 3600 * 1000);
  const summary = result.offline;
  assert.ok(summary, "应返回闭关归来摘要");
  assert.equal(summary.awaySeconds, 7200);
  assert.equal(summary.appliedSeconds, 7200);
  assert.equal(summary.capped, false);
  close(summary.efficiency, 0.5);
  close(summary.qi, 0.15 * 7200 * 0.5, 1e-7);
  close(summary.cultivation, 24, 1e-7);
  close(s.qi, summary.qi, 1e-7);
  close(s.cultivation, 24, 1e-7);
  assert.equal(summary.travelReady, false);

  const next = Game.sync(s, T0 + 2 * 3600 * 1000 + 5_000);
  assert.equal(next.offline, null, "归来后不应再次弹窗");
  assert.equal(next.cultivation, 0, "修为已满不再增长");

  const online = fresh();
  const under = Game.sync(online, T0 + (OFFLINE_MIN_SECONDS - 1) * 1000);
  assert.equal(under.offline, null);
  close(under.qi, 0.15 * (OFFLINE_MIN_SECONDS - 1), 1e-9);
});

test("闭关与修炼速度：闭关固定 4 小时 / 50%，坐忘篇提高的是修炼速度", () => {
  const s = fresh({ realm: 2 });
  s.upgrades.turtle = UPGRADES.turtle.maxLevel;
  const e = Game.getEffects(s);
  assert.equal(e.offlineCapSeconds, 4 * 3600);
  close(e.offlineEfficiency, 0.5);
  const base = fresh({ realm: 2 });
  close(Game.getCultivationSpeed(s), Game.getCultivationSpeed(base) + UPGRADES.turtle.maxLevel * UPGRADES.turtle.speedPerLevel, 1e-9);
  const away = 30 * 3600 * 1000;
  const result = Game.sync(s, T0 + away);
  assert.equal(result.offline.capped, true);
  assert.equal(result.offline.appliedSeconds, 4 * 3600);
  assert.equal(result.offline.awaySeconds, 30 * 3600);
  close(result.offline.qi, e.qiPerSec * 4 * 3600 * 0.5, 1e-5);
  close(s.cultivation, 200, 1e-7);
});

test("时钟回拨：不会扣资源，之后从当前时刻重新累积", () => {
  const s = fresh({ qi: 10 });
  Game.sync(s, T0 + 10_000);
  const qiAfter = s.qi;
  const back = Game.sync(s, T0 + 2_000);
  assert.equal(back.qi, 0);
  assert.equal(s.qi, qiAfter);
  assert.equal(s.lastTick, T0 + 2_000);
  const forward = Game.sync(s, T0 + 12_000);
  assert.ok(forward.qi > 0);
  close(forward.qi, 0.15 * 10, 1e-9);
});

test("功法：灵气不足不可买，价格随重数增长，境界门禁与满级生效", () => {
  const s = fresh();
  assert.equal(Game.getUpgradeCost(s, "breathing"), 12);
  assert.equal(Game.buyUpgrade(s, "breathing", T0).reason, "qi");
  s.qi = 500_000;
  const beforeCost = Game.getUpgradeCost(s, "breathing");
  const res = Game.buyUpgrade(s, "breathing", T0);
  assert.equal(res.ok, true);
  assert.equal(res.level, 1);
  assert.equal(s.upgrades.breathing, 1);
  close(s.qi, 500_000 - beforeCost, 1e-9);
  assert.ok(Game.getUpgradeCost(s, "breathing") > beforeCost);

  assert.equal(Game.buyUpgrade(s, "marrow", T0).reason, "locked");
  s.realm = 1;
  assert.equal(Game.buyUpgrade(s, "marrow", T0).ok, true);
  assert.equal(Game.buyUpgrade(s, "turtle", T0).reason, "locked");
  s.realm = 2;
  s.upgrades.turtle = UPGRADES.turtle.maxLevel;
  assert.equal(Game.getUpgradeCost(s, "turtle"), Infinity);
  assert.equal(Game.buyUpgrade(s, "turtle", T0).reason, "max");
  assert.equal(Game.buyUpgrade(s, "nope", T0).reason, "unknown");
  assert.equal(Game.buyUpgrade(s, "dayan", T0).reason, "locked");
  s.realm = UPGRADES.dayan.unlockStage;
  const before = Game.getEffects(s);
  s.qi = 1_000_000;
  assert.equal(Game.buyUpgrade(s, "dayan", T0).ok, true);
  const after = Game.getEffects(s);
  close(after.qiPerSec, before.qiPerSec, 1e-9, "功法不再改变聚气速度");
  close(after.cultivationSpeed, before.cultivationSpeed + UPGRADES.dayan.speedPerLevel, 1e-9);
  close(after.cultivationPerSec, before.cultivationPerSec * after.cultivationSpeed / before.cultivationSpeed, 1e-9);
  assert.equal(Game.buyUpgrade(s, "array", T0).reason, "unknown", "聚灵阵已从功法移出，成为洞府阵法");
});

test("功法与丹药：修炼速度按重数线性相加，聚气丹与洗髓丹仍生效", () => {
  const base = fresh();
  const marrow = fresh(); marrow.upgrades.marrow = 10;
  close(Game.getCultivationSpeed(marrow), 1 + 10 * UPGRADES.marrow.speedPerLevel, 1e-9);
  const baseEff = Game.getEffects(base);
  const marrowEff = Game.getEffects(marrow);
  close(marrowEff.cultivationPerSec, baseEff.cultivationPerSec * (1 + 10 * UPGRADES.marrow.speedPerLevel), 1e-9);
  close(marrowEff.tapCultivation, baseEff.tapCultivation * (1 + 10 * UPGRADES.marrow.speedPerLevel), 1e-9);
  close(marrowEff.qiPerSec, baseEff.qiPerSec, 1e-9);
  close(marrowEff.tapQi, baseEff.tapQi, 1e-9);
  const pill = fresh(); pill.pills.qi = 5;
  close(Game.getEffects(pill).qiPerSec, 0.15 * 1.1, 1e-9);
  close(Game.getEffects(pill).tapQi, 1.1, 1e-9);
  const insight = fresh(); insight.pills.insight = 4;
  close(Game.getEffects(insight).cultivationPerSec, Game.getEffects(base).cultivationPerSec * 1.08, 1e-9);
});

test("小破境：修为扣减、境界提升、纪事与后续需求正确", () => {
  const s = fresh({ qi: 0 });
  s.cultivation = 30;
  const status = Game.getBreakthroughStatus(s);
  assert.equal(status.ok, true);
  assert.equal(status.reason, null);
  const res = Game.breakthrough(s, T0);
  assert.equal(res.ok, true);
  assert.equal(res.realm.name, "炼气二层");
  assert.equal(s.realm, 1);
  close(s.cultivation, 6, 1e-9);
  assert.equal(s.breakthroughs, 1);
  assert.equal(Game.getRequirement(s), 72);
  assert.equal(s.journal[0].title, "破境 · 炼气二层");
  assert.equal(s.journal[0].type, "realm");
  const effects = Game.getEffects(s);
  close(effects.qiPerSec, 0.15 * 1.26, 1e-9);
  assert.equal(Game.breakthrough(s, T0).reason, "cultivation");
});

test("大破境：四个关口必须炼制并服用对应破境丹", () => {
  const expectations = [
    [8, "zhuji", 9, "筑基丹"], [11, "jiejin", 12, "结金丹"],
    [14, "huaying", 15, "化婴丹"], [17, "huashen", 18, "化神丹"]
  ];
  for (const [from, key, to, name] of expectations) {
    const s = fresh({ realm: from, qi: 1e9, herbs: 1000 });
    s.cultivation = Game.getRequirement(s);
    const recipe = BREAK_PILLS[key];
    assert.equal(recipe.name, name);
    assert.equal(recipe.fromStage, from);
    assert.equal(Game.getBreakPill(s).key, key);
    const status = Game.getBreakthroughStatus(s);
    assert.equal(status.reason, "pill");
    assert.equal(status.pill.name, name);
    const failed = Game.breakthrough(s, T0);
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, "pill");
    assert.equal(s.realm, from, "没有破境丹时境界不应变化");

    const crafted = Game.craftBreakPill(s, key, T0);
    assert.equal(crafted.ok, true);
    assert.equal(s.pills.breakthrough[key], 1);
    assert.equal(Game.craftBreakPill(s, key, T0).reason, "have");
    assert.equal(Game.getBreakthroughStatus(s).ok, true);

    const res = Game.breakthrough(s, T0);
    assert.equal(res.ok, true);
    assert.equal(res.realm.name, REALMS[to].name);
    assert.equal(s.realm, to);
    assert.equal(res.pillUsed.name, name);
    assert.equal(s.pills.breakthrough[key], 0, "破境丹应被消耗");
  }
});

test("破境丹炼制：资源不足会失败，非关口不可炼制", () => {
  const s = fresh({ realm: 8, qi: 3499, herbs: 15 });
  s.cultivation = Game.getRequirement(s);
  assert.equal(Game.craftBreakPill(s, "zhuji", T0).reason, "qi");
  s.qi = 3500; s.herbs = 14;
  assert.equal(Game.craftBreakPill(s, "zhuji", T0).reason, "herbs");
  assert.equal(s.realm, 8);
  s.herbs = 15;
  assert.equal(Game.craftBreakPill(s, "zhuji", T0).ok, true);
  close(s.qi, 0, 1e-9);
  assert.equal(s.herbs, 0);
  s.realm = 9; s.qi = 1e9; s.herbs = 100;
  assert.equal(Game.craftBreakPill(s, "zhuji", T0).reason, "notNeeded");
  assert.equal(Game.craftBreakPill(s, "jiejin", T0).reason, "notNeeded");
});

test("终境：化神初期后不可再破境，但可以继续吐纳", () => {
  const s = fresh({ realm: 18 });
  assert.equal(Game.getRequirement(s), Infinity);
  assert.equal(Game.getNextRealm(s), null);
  const status = Game.getBreakthroughStatus(s);
  assert.equal(status.reason, "max");
  assert.equal(Game.breakthrough(s, T0).ok, false);
  const r = Game.tap(s, T0);
  assert.equal(r.ok, true);
  close(s.qi, Game.getEffects(s).tapQi, 1e-9);
  assert.equal(s.cultivation, Game.getEffects(s).tapCultivation);
});

test("丹房：炼气三层开启，丹药永久加成且成本逐枚增长", () => {
  const locked = fresh();
  assert.equal(Game.craftPill(locked, "qi", T0).reason, "locked");

  const s = fresh({ realm: 2, qi: 1000, herbs: 100 });
  const base = Game.getEffects(s).qiPerSec;
  const cost0 = Game.getPillCost(s, "qi");
  assert.deepEqual(cost0, { herbs: 3, qi: 45 });
  const res = Game.craftPill(s, "qi", T0);
  assert.equal(res.ok, true);
  assert.equal(s.pills.qi, 1);
  assert.equal(s.qi, 955);
  assert.equal(s.herbs, 97);
  close(Game.getEffects(s).qiPerSec, base * 1.02, 1e-9);
  assert.deepEqual(Game.getPillCost(s, "qi"), { herbs: 4, qi: 59 });
  assert.equal(s.flags.firstQiPill, true);
  assert.equal(s.journal[0].title, "初炼聚气丹");
  assert.equal(Game.craftPill(s, "unknown", T0).reason, "unknown");

  const beforeInsightCultivation = Game.getEffects(s).cultivationPerSec;
  const beforeQ = s.qi, beforeH = s.herbs;
  assert.equal(Game.craftPill(s, "insight", T0).ok, true);
  assert.equal(s.qi, beforeQ - 90);
  assert.equal(s.herbs, beforeH - 3);
  close(Game.getEffects(s).cultivationPerSec, beforeInsightCultivation * 1.02, 1e-9);

  const poorHerbs = fresh({ realm: 2, qi: 1e9, herbs: 0 });
  assert.equal(Game.craftPill(poorHerbs, "qi", T0).reason, "herbs");
  const poorQi = fresh({ realm: 2, qi: 0, herbs: 100 });
  assert.equal(Game.craftPill(poorQi, "qi", T0).reason, "qi");
});

test("灵田：炼气二层开启，三畦播种、成熟、收成并续种", () => {
  const locked = fresh();
  assert.equal(Game.tendGarden(locked, T0).reason, "locked");
  const s = fresh({ realm: 1 });
  const stats = Game.getGardenStats(s);
  assert.equal(stats.growSeconds, 120);
  assert.equal(stats.yieldPerPlot, 2);
  assert.equal(stats.upgradeCost, 4);
  let r = Game.tendGarden(s, T0);
  assert.deepEqual({ harvested: r.harvested, planted: r.planted, herbs: r.herbs }, { harvested: 0, planted: 3, herbs: 0 });
  assert.equal(s.herbs, 0);
  const noop = Game.tendGarden(s, T0 + 30_000);
  assert.deepEqual({ harvested: noop.harvested, planted: noop.planted }, { harvested: 0, planted: 0 });

  // 洞府外事会停功；若要验证闭关归来灵田提示，先回修行页续修。
  assert.equal(Game.resumeCultivation(s, T0 + 30_000).ok, true);
  const ready = Game.sync(s, T0 + 120_000);
  assert.equal(ready.offline.readyPlots, 3);
  r = Game.tendGarden(s, T0 + 120_000);
  assert.equal(r.harvested, 3);
  assert.equal(r.herbs, 6);
  assert.equal(r.planted, 3);
  assert.equal(s.herbs, 6);
  assert.equal(s.garden.harvests, 3);
  assert.equal(s.flags.firstHarvest, true);
  assert.ok(s.journal.some((j) => j.title === "初收灵草"));
  assert.ok(s.garden.plots.every((p) => p.readyAt === T0 + 240_000));

  const upgraded = Game.buyGardenUpgrade(s, T0 + 120_000);
  assert.equal(upgraded.ok, true);
  assert.equal(s.garden.level, 1);
  assert.equal(s.herbs, 2);
  assert.equal(Game.getGardenStats(s).growSeconds, 110);
  assert.equal(Game.buyGardenUpgrade(s, T0 + 120_000).reason, "herbs");
});

test("灵田：春雨诀提高产量、有满级，离线成熟不会被自动收走", () => {
  const s = fresh({ realm: 2, herbs: 1e9 });
  for (let i = 0; i < GARDEN_MAX_LEVEL; i++) assert.equal(Game.buyGardenUpgrade(s, T0).ok, true);
  const g = Game.getGardenStats(s);
  assert.equal(g.level, GARDEN_MAX_LEVEL);
  assert.equal(g.maxed, true);
  assert.equal(g.growSeconds, 45);
  assert.equal(g.yieldPerPlot, 6);
  assert.equal(Game.buyGardenUpgrade(s, T0).reason, "max");
  const herbsBeforeOffline = s.herbs;
  Game.plantGarden(s, T0);
  assert.equal(Game.resumeCultivation(s, T0).ok, true);
  const result = Game.sync(s, T0 + 5 * 60_000);
  assert.equal(result.offline.readyPlots, 3);
  assert.equal(s.herbs, herbsBeforeOffline, "成熟灵草需亲手采收");
  const h = Game.harvestGarden(s, T0 + 5 * 60_000);
  assert.equal(h.harvested, 3);
  assert.equal(h.herbs, 18);
  assert.ok(s.garden.plots.every((p) => p.plantedAt === null), "只收不种");
});

test("云游：炼气三层开启，行程未满不可领，归来得灵草/灵气/见闻", () => {
  const locked = fresh();
  assert.equal(Game.startTravel(locked, "shandong", T0).reason, "locked");
  const s = fresh({ realm: 2 });
  assert.equal(Game.startTravel(s, "nope", T0).reason, "unknown");
  assert.equal(Game.startTravel(s, "gudu", T0).reason, "locked");
  const start = Game.startTravel(s, "shandong", T0);
  assert.equal(start.ok, true);
  assert.equal(start.endsAt, T0 + 300_000);
  assert.equal(Game.startTravel(s, "shandong", T0 + 1000).reason, "busy");
  const early = Game.claimTravel(s, T0 + 100_000);
  assert.equal(early.ok, false);
  assert.equal(early.reason, "traveling");
  assert.equal(early.remainingSeconds, 200);

  const qiPerSec = Game.getEffects(s).qiPerSec;
  const res = Game.claimTravel(s, T0 + 300_000);
  assert.equal(res.ok, true);
  assert.equal(res.isNew, true);
  assert.equal(res.herbs, 2);
  close(res.qi, qiPerSec * 180, 1e-7);
  assert.equal(s.herbs, 2);
  assert.equal(s.travel.trips, 1);
  assert.equal(s.travel.active, null);
  assert.equal(s.travel.discovered.shandong, 1);
  assert.equal(res.note.title, TRAVELS[0].notes[0].title);
  assert.equal(s.journal[0].title, "见闻 · " + res.note.title);
  assert.equal(Game.claimTravel(s, T0 + 300_000).reason, "idle");
});

test("云游：见闻依次收录，集满后重游不再重复计数；可按境界解锁新地点", () => {
  const s = fresh({ realm: 5 });
  for (let i = 0; i < 5; i++) {
    const startAt = T0 + i * 1_000_000;
    assert.equal(Game.startTravel(s, "shandong", startAt).ok, true);
    const res = Game.claimTravel(s, startAt + 300_000);
    assert.equal(res.ok, true);
    assert.equal(res.totalNotes, 4);
    assert.equal(res.isNew, i < 4);
    assert.equal(res.discovered, Math.min(i + 1, 4));
    assert.equal(res.note.title, TRAVELS[0].notes[Math.min(i, 3)].title);
  }
  assert.equal(s.travel.trips, 5);
  assert.equal(s.travel.discovered.shandong, 4);
  assert.equal(Game.startTravel(s, "gudu", T0 + 6_000_000).ok, true);
  assert.equal(Game.startTravel(s, "shandong", T0 + 7_000_000).reason, "claimFirst");
  assert.equal(Game.startTravel(s, "yunmeng", T0 + 7_000_000).reason, "locked");
  const claimed = Game.claimTravel(s, T0 + 7_200_000);
  assert.equal(claimed.isNew, true);
  assert.equal(claimed.destinationName, "落霞古渡");
  assert.equal(Game.startTravel(s, "yunmeng", T0 + 7_200_000).reason, "locked");
  s.realm = 9;
  assert.equal(Game.startTravel(s, "yunmeng", T0 + 7_200_000).ok, true);
});

test("存档往返：完整保存、坏档可恢复、非法数值会被清洗", () => {
  const s = fresh({ realm: 2, qi: 123.45, herbs: 9 });
  s.formation.level = 3;
  s.stones = 77;
  s.upgrades.breathing = 4;
  s.upgrades.turtle = 2;
  s.pills.qi = 2;
  s.pills.breakthrough.zhuji = 0;
  Game.plantGarden(s, T0);
  Game.startTravel(s, "shandong", T0);
  Game.tap(s, T0 + 1000);
  const saved = JSON.stringify(s);
  const loaded = Game.load(saved, T0 + 5000);
  assert.equal(loaded.createdAt, s.createdAt);
  assert.equal(loaded.lastTick, s.lastTick);
  assert.equal(loaded.realm, 2);
  close(loaded.qi, s.qi, 1e-9);
  assert.deepEqual(loaded.upgrades, s.upgrades);
  assert.deepEqual(loaded.formation, s.formation);
  assert.equal(loaded.stones, 77);
  assert.deepEqual(loaded.garden.plots, s.garden.plots);
  assert.deepEqual(loaded.travel.active, s.travel.active);
  assert.equal(loaded.journal.length, s.journal.length);
  assert.equal(loaded.journal[0].title, s.journal[0].title);
  assert.equal(loaded.pills.qi, 2);

  for (const bad of ["", "{broken", "null", "[]", "123", null]) {
    const recovered = Game.load(bad, T0);
    assert.equal(recovered.realm, 0);
    assert.equal(recovered.journal.length, 1);
  }

  const dirty = Game.load(JSON.stringify({
    realm: 999, qi: -50, cultivation: 1e30, herbs: -1, taps: "many",
    upgrades: { breathing: -3, array: "x", turtle: 999, dayan: 999, __proto__: 10, evil: 2 },
    stones: -5,
    garden: { level: 999, plots: [{ plantedAt: 1, readyAt: 0 }, null, { plantedAt: "x", readyAt: 5 }] },
    pills: { qi: -2, insight: 3.9, breakthrough: { zhuji: 4, jiejin: -1 } },
    travel: { active: { id: "shandong", startedAt: 100, endsAt: 50 }, trips: -1, discovered: { shandong: 99 } },
    journal: [{ type: "<script>", title: "a", text: "b", at: 1 }, { title: 2 }],
    settings: { sound: false, haptic: "yes" },
    flags: { guideDismissed: true, firstHarvest: 1, "bad key": true }
  }), T0 + 1234);
  assert.equal(dirty.realm, REALMS.length - 1);
  assert.equal(dirty.qi, 0);
  assert.equal(dirty.herbs, 0);
  assert.equal(dirty.taps, 0);
  assert.equal(dirty.upgrades.breathing, 0);
  assert.equal(dirty.upgrades.dayan, UPGRADES.dayan.maxLevel);
  assert.equal(dirty.upgrades.turtle, UPGRADES.turtle.maxLevel);
  assert.equal(dirty.upgrades.array, undefined);
  assert.equal(dirty.formation.level, 0);
  assert.equal(dirty.stones, 0);
  assert.equal(dirty.upgrades.evil, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(dirty.upgrades, "evil"), false);
  assert.equal(dirty.garden.level, GARDEN_MAX_LEVEL);
  assert.equal(dirty.garden.plots.length, 3);
  assert.ok(dirty.garden.plots.every((p) => p.plantedAt === null));
  assert.equal(dirty.pills.qi, 0);
  assert.equal(dirty.pills.insight, 3);
  assert.equal(dirty.pills.breakthrough.zhuji, 4);
  assert.equal(dirty.pills.breakthrough.jiejin, 0);
  assert.equal(dirty.travel.active, null);
  assert.equal(dirty.travel.trips, 0);
  assert.equal(dirty.travel.discovered.shandong, 4);
  assert.equal(dirty.settings.sound, false);
  assert.equal(dirty.settings.haptic, true);
  assert.equal(dirty.flags.guideDismissed, true);
  assert.equal(dirty.flags.firstHarvest, undefined);
  assert.equal(dirty.flags["bad key"], undefined);
  assert.ok(isFinite(dirty.cultivation));
  assert.ok(dirty.cultivation <= Game.getRequirement(dirty));
});

test("纪事上限：只保留最近 48 则，避免存档无限增长", () => {
  const s = fresh();
  for (let i = 0; i < 70; i++) Game.addJournal(s, "note", "第 " + i + " 则", "记于山中。", T0 + i);
  assert.equal(s.journal.length, JOURNAL_LIMIT);
  assert.equal(s.journal[0].title, "第 69 则");
  assert.equal(s.journal[JOURNAL_LIMIT - 1].title, "第 22 则");
  const loaded = Game.load(JSON.parse(JSON.stringify(s)), T0 + 1000);
  assert.equal(loaded.journal.length, JOURNAL_LIMIT);
});

test("节奏护栏：境界门槛逐级拉长，首个破境需二十余秒，后期以日计", () => {
  assert.equal(REALMS.length, 19);
  let prev = 0;
  for (let i = 0; i < REALMS.length - 1; i++) {
    const req = REALMS[i].threshold;
    assert.ok(req > prev);
    if (i > 0) {
      const growth = req / prev;
      assert.ok(growth > 2.03 && growth < 3.05, `境界 ${i} 门槛倍率 ${growth.toFixed(2)} 应落在 2.03~3.05`);
    }
    prev = req;
  }
  assert.ok(REALMS[REALMS.length - 2].threshold >= 1e8, "终境门槛应足够长远");

  // 初入山门：不买任何功法、每秒两次吐纳，模拟到首次破境。
  const s = fresh();
  let seconds = 0;
  let achieved = false;
  for (let sec = 1; sec <= 60 && !achieved; sec++) {
    for (let t = 0; t < 2; t++) Game.tap(s, T0 + sec * 1000);
    Game.sync(s, T0 + sec * 1000);
    if (Game.getBreakthroughStatus(s).ok) {
      achieved = true;
      seconds = sec;
      const r = Game.breakthrough(s, T0 + sec * 1000);
      assert.equal(r.realm.name, "炼气二层");
    }
  }
  assert.equal(achieved, true);
  assert.ok(seconds >= 20 && seconds <= 45, `首次破境应在 20~45 秒（实际 ${seconds} 秒）`);

  // 24 个游戏小时内，资源与境界都应保持有限、可继续游玩。
  const late = fresh();
  const eightHours = 8 * 3600;
  for (let sec = 5; sec <= eightHours; sec += 5) {
    const now = T0 + sec * 1000;
    if (sec % 10 === 5) Game.tap(late, now);
    Game.sync(late, now);
    if (Game.getBreakthroughStatus(late).ok) Game.breakthrough(late, now);
  }
  assert.ok(late.realm >= 1, "挂机也应能推进");
  assert.ok(late.realm <= 7, "八小时纯挂机不应过快突破到炼气八层以上");
  assert.ok(Number.isFinite(late.qi) && late.qi >= 0);

  assert.equal(Object.keys(UPGRADES).length, 4);
  assert.deepEqual([...UPGRADE_KEYS], ["breathing", "marrow", "turtle", "dayan"]);
  assert.equal(FORMATION_MAX_LEVEL, 9);
});
