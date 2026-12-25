"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const {
  Game, REALMS, TRAITS, TRAIT_BY_ID, ATTRS, ATTR_KEYS, ADVENTURES, ADVENTURE_BY_ID,
  SECT_TIERS, SECT_BY_ID, INITIAL_ATTR_POINTS
} = engine;

const T0 = 1_800_000_000_000;
const KEYS = ["physique", "spirit", "sense", "agility"];
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-8), `${a} ≈ ${b}`);
const sum = (obj) => ATTR_KEYS.reduce((n, key) => n + (obj[key] || 0), 0);

function withOffers(ids) {
  const state = Game.createState(T0);
  state.traits.offered = ids.slice(0, 3);
  return state;
}

// 均衡加点的参考修士：把当前境界应得属性点按 体魄→灵性→神识→身法 轮流分配。
function referenceFighter(realm, traitId) {
  const state = Game.createState(T0);
  state.realm = realm;
  state.traits.chosen = !!traitId;
  state.traits.id = traitId || null;
  const total = Game.attrPointsByRealm(realm);
  state.attrEarned = total;
  state.attrs = { free: total, physique: 0, spirit: 0, sense: 0, agility: 0 };
  for (let i = 0; i < total; i++) state.attrs[KEYS[i % KEYS.length]] += 1;
  state.attrs.free = 0;
  state.lastTick = T0;
  return state;
}

test("词条池与初始状态：六道缘法、三选一、初始 5 点属性", () => {
  assert.equal(TRAITS.length, 6);
  assert.equal(new Set(TRAITS.map((t) => t.id)).size, 6);
  for (const trait of TRAITS) {
    assert.ok(trait.name && trait.glyph && trait.summary && trait.desc && trait.flavor, trait.id + " 文案应完整");
    assert.ok(trait.bonus && Object.keys(trait.bonus).length > 0, trait.id + " 应有词条效果");
  }
  const ids = new Set(TRAITS.map((t) => t.id));
  for (const trait of TRAITS) assert.ok(Object.keys(trait.bonus).every((key) => ["physique", "spirit", "sense", "agility", "hpPct", "atkPct", "critAdd", "critDamageAdd", "dodgeAdd", "cultPct", "gardenYieldAdd"].includes(key)), trait.id);

  const s = Game.createState(T0);
  assert.equal(s.traits.chosen, false);
  assert.equal(s.traits.id, null);
  assert.equal(s.traits.offered.length, 3);
  assert.equal(new Set(s.traits.offered).size, 3);
  assert.ok(s.traits.offered.every((id) => ids.has(id)));
  assert.equal(s.attrs.free, INITIAL_ATTR_POINTS);
  assert.equal(s.attrEarned, INITIAL_ATTR_POINTS);
  assert.deepEqual(s.attrs, { free: 5, physique: 0, spirit: 0, sense: 0, agility: 0 });
  assert.deepEqual(s.adventure.progress, { qinglan: 0, heishui: 0, jianzhong: 0, yunmeng: 0, guixu: 0, tianmen: 0 });
  assert.deepEqual(s.sect.progress, { waimen: 0, neimen: 0, zhenzhuan: 0, shouxi: 0, zhanglao: 0 });
  assert.equal(Game.getPlayerTitle(s), "无名散修");

  // 词条三选一应是随机组合，而不是固定的同一组。
  const sets = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const offers = Game.rollTraitOffers(seed * 7919);
    assert.equal(offers.length, 3);
    assert.equal(new Set(offers).size, 3);
    sets.add(offers.slice().sort().join(","));
  }
  assert.ok(sets.size >= 5, "30 个种子应至少产生 5 种不同的三选一组合");
});

test("开局择词条：只能从三选一里挑一个，先分配或不分配皆可，且不可反悔", () => {
  const s = withOffers(["swordbone", "daoti", "huigen"]);
  assert.equal(Game.allocateAttr(s, "spirit", 1).reason, "origin", "未择词条前不能加点");
  assert.equal(Game.confirmOrigin(s, "qingjing", { spirit: 1 }, T0).reason, "trait", "不在三选一内的词条应被拒绝");
  assert.equal(Game.confirmOrigin(s, "swordbone", { spirit: -1 }, T0).reason, "allocation");
  assert.equal(Game.confirmOrigin(s, "swordbone", { spirit: 1.5 }, T0).reason, "allocation");
  assert.equal(Game.confirmOrigin(s, "swordbone", { agility: 6 }, T0).reason, "points");
  assert.equal(s.traits.chosen, false, "失败的确认不应改变状态");
  assert.equal(s.attrs.free, 5);

  const res = Game.confirmOrigin(s, "swordbone", { physique: 2, spirit: 2, sense: 1 }, T0 + 1);
  assert.equal(res.ok, true);
  assert.equal(res.trait.name, "剑骨");
  assert.equal(res.remaining, 0);
  assert.equal(s.traits.chosen, true);
  assert.equal(s.traits.id, "swordbone");
  assert.deepEqual(s.attrs, { free: 0, physique: 2, spirit: 2, sense: 1, agility: 0 });
  assert.equal(s.attrEarned, 5, "初始分配不产生额外属性点");
  assert.equal(s.journal[0].title, "择缘 · 剑骨");
  assert.equal(s.flags.firstHarvest, undefined);

  assert.equal(Game.confirmOrigin(s, "daoti", {}, T0 + 2).reason, "chosen");
  assert.equal(s.traits.id, "swordbone", "词条一经选定不可反悔");
  assert.equal(Game.allocateAttr(s, "spirit", 1).reason, "points", "5 点已分完");
  assert.equal(Game.allocateAttr(s, "nope", 1).reason, "attr");
  assert.equal(Game.allocateAttr(s, "spirit", 0).reason, "count");
  assert.equal(Game.allocateAttr(s, "spirit", 1.2).reason, "count");
  s.attrEarned += 2;
  s.attrs.free += 2;
  const add = Game.allocateAttr(s, "spirit", 2);
  assert.deepEqual(add, { ok: true, attr: "spirit", value: 4, remaining: 0 });
  assert.equal(s.attrs.free, 0);
});

test("四维属性与词条正确折算为战斗面板", () => {
  const s = Game.createState(T0);
  s.traits.chosen = true;
  s.traits.id = "daoti";
  s.realm = 7;
  s.attrs = { free: 2, physique: 3, spirit: 4, sense: 2, agility: 1 };
  s.attrEarned = 18;
  const c = Game.getCombatStats(s);
  assert.deepEqual(c.attrs, { physique: 5, spirit: 4, sense: 2, agility: 1 });
  assert.equal(c.maxHp, Math.round((90 + 5 * 14 + 7 * 22) * 1.10));
  assert.equal(c.attack, Math.round(12 + 4 * 3 + 7 * 7));
  assert.equal(c.defense, Math.round(3 + 5 * 0.8 + 7 * 1.5));
  close(c.critChance, 0.05 + 2 * 0.006);
  close(c.dodge, 1 * 0.005);
  close(c.critMult, 1.5);
  assert.equal(c.traitId, "daoti");

  const base = referenceFighter(4, "huigen");
  const h = Game.getCombatStats(base);
  close(h.critMult, 1.7);
  assert.equal(h.attrs.sense, base.attrs.sense + 2);
  const wind = Game.getCombatStats(referenceFighter(4, "fengling"));
  close(wind.dodge, Math.min(0.35, wind.attrs.agility * 0.005 + 0.03));
  const sword = Game.getCombatStats(referenceFighter(4, "swordbone"));
  const raw = referenceFighter(4, null);
  assert.equal(sword.attrs.spirit, raw.attrs.spirit + 2);
  assert.ok(sword.attack > Game.getCombatStats(raw).attack);
});

test("破境授予属性点：小破境 +2，筑基/金丹/元婴/化神再 +2", () => {
  assert.equal(Game.attrPointsForBreakthrough(1), 2);
  assert.equal(Game.attrPointsForBreakthrough(8), 2);
  assert.equal(Game.attrPointsForBreakthrough(9), 4);
  assert.equal(Game.attrPointsForBreakthrough(12), 4);
  assert.equal(Game.attrPointsForBreakthrough(15), 4);
  assert.equal(Game.attrPointsForBreakthrough(18), 4);
  assert.equal(Game.attrPointsByRealm(0), 5);
  assert.equal(Game.attrPointsByRealm(1), 7);
  assert.equal(Game.attrPointsByRealm(4), 13);
  assert.equal(Game.attrPointsByRealm(7), 19);
  assert.equal(Game.attrPointsByRealm(10), 27);
  assert.equal(Game.attrPointsByRealm(13), 35);
  assert.equal(Game.attrPointsByRealm(16), 43);
  assert.equal(Game.attrPointsByRealm(18), 5 + 18 * 2 + 4 * 2);

  const s = withOffers(["qingnang", "daoti", "huigen"]);
  Game.confirmOrigin(s, "qingnang", {}, T0);
  s.cultivation = 30;
  const first = Game.breakthrough(s, T0);
  assert.equal(first.ok, true);
  assert.equal(first.attrPoints, 2);
  assert.equal(s.attrs.free, 7);
  assert.equal(s.attrEarned, 7);

  // 到筑基后期时已得点数应满足公式；炼制并服用破境丹后再破一境，+4。
  s.realm = 11;
  s.attrEarned = Game.attrPointsByRealm(11);
  s.attrs.free = s.attrEarned - sum(s.attrs);
  s.cultivation = Game.getRequirement(s);
  s.qi = 1000000;
  s.herbs = 100;
  assert.equal(Game.craftBreakPill(s, "jiejin", T0).ok, true);
  const breakthrough = Game.breakthrough(s, T0);
  assert.equal(breakthrough.ok, true);
  assert.equal(breakthrough.attrPoints, 4);
  assert.equal(s.realm, 12);
  assert.equal(s.attrEarned, Game.attrPointsByRealm(12));
});

test("词条修行效果：清静心 +5% 修为，青囊传人每畦多收 1 株", () => {
  const plain = withOffers(["qingjing", "daoti", "huigen"]);
  const calm = withOffers(["qingjing", "daoti", "huigen"]);
  Game.confirmOrigin(calm, "qingjing", {}, T0);
  plain.realm = 2; calm.realm = 2;
  const e0 = Game.getEffects(plain), e1 = Game.getEffects(calm);
  close(e1.cultivationPerSec, e0.cultivationPerSec * 1.05);
  close(e1.tapCultivation, e0.tapCultivation * 1.05);
  close(e1.qiPerSec, e0.qiPerSec, 1e-9);
  close(e1.cultPct, 0.05);

  const herb = withOffers(["qingnang", "daoti", "huigen"]);
  Game.confirmOrigin(herb, "qingnang", {}, T0);
  herb.realm = 1;
  assert.equal(Game.getGardenStats(plain).yieldPerPlot, 2);
  assert.equal(Game.getGardenStats(herb).yieldPerPlot, 3);
  Game.tendGarden(herb, T0);
  const harvest = Game.tendGarden(herb, T0 + 120000);
  assert.equal(harvest.harvested, 3);
  assert.equal(harvest.herbs, 9, "三畦 × 3 株");
  assert.equal(herb.herbs, 9);
});

test("山外除祟：按境界与前后卷解锁，不可跳过顺序", () => {
  const s = Game.createState(T0);
  s.traits.chosen = true;
  s.traits.id = "swordbone";
  assert.equal(Game.getAdventureStatus(s, "qinglan").lockedReason, "realm");
  assert.equal(Game.challengeAdventure(s, "qinglan", T0).reason, "realm");
  assert.equal(s.adventure.attempts, 0, "未解锁时不应消耗挑战次数");
  assert.equal(Game.challengeAdventure(s, "nope", T0).reason, "unknown");

  s.realm = 1;
  assert.equal(Game.getAdventureStatus(s, "qinglan").canChallenge, true);
  assert.equal(Game.getAdventureStatus(s, "qinglan").lockedReason, null);
  s.realm = 7;
  assert.equal(Game.getAdventureStatus(s, "heishui").lockedReason, "previous");
  s.realm = 16;
  assert.equal(Game.getAdventureStatus(s, "heishui").lockedReason, "previous");
  assert.equal(Game.challengeAdventure(s, "heishui", T0).reason, "previous");
  s.adventure.progress.qinglan = 3;
  assert.equal(Game.getAdventureStatus(s, "heishui").canChallenge, true);
  assert.equal(Game.getAdventureStatus(s, "jianzhong").lockedReason, "previous");
  for (const chapter of ADVENTURES) {
    assert.ok(chapter.encounters.length === 3, chapter.id);
    assert.ok(chapter.reward.attrPoints >= 1);
  }
});

test("回合制斗法确定性：同属性同种子重演同一结果，日志与气血自洽", () => {
  const player = Game.getCombatStats(referenceFighter(4, "swordbone"));
  const enemy = ADVENTURE_BY_ID.heishui.encounters[1];
  const a = Game.resolveBattle(player, enemy, 123456789);
  const b = Game.resolveBattle(player, enemy, 123456789);
  assert.deepEqual(a, b, "相同种子应完全可复现");
  assert.equal(a.win, true);
  assert.equal(a.enemyHp, 0);
  assert.ok(a.playerHp > 0 && a.playerHp <= player.maxHp);
  assert.equal(a.rounds[a.rounds.length - 1].enemyHp, 0);
  assert.ok(a.rounds.every((r) => r.playerHp >= 0 && r.playerHp <= player.maxHp && r.enemyHp >= 0 && r.enemyHp <= enemy.hp));
  assert.ok(a.rounds.every((r) => r.text && r.damage >= 0));
  assert.ok(a.rounds.some((r) => r.actor === "player") && a.rounds.some((r) => r.actor === "enemy"));
  const weak = { maxHp: 1, attack: 1, defense: 0, critChance: 0, critMult: 1.5, dodge: 0 };
  const lose = Game.resolveBattle(weak, enemy, 42);
  assert.equal(lose.win, false);
  assert.equal(lose.playerHp, 0);
  assert.ok(lose.enemyHp > 0);
});

test("山外除祟：弱修士会战败且不扣资源，完成三战后首通奖励只发一次", () => {
  const s = Game.createState(T0);
  s.realm = 1;
  s.traits.chosen = true;
  s.traits.id = "qingnang";
  s.attrs = { free: 7, physique: 0, spirit: 0, sense: 0, agility: 0 };
  s.attrEarned = 7;
  s.qi = 50; s.herbs = 4;
  s.adventure.progress.qinglan = 2;
  const lost = Game.challengeAdventure(s, "qinglan", T0);
  assert.equal(lost.ok, true);
  assert.equal(lost.win, false);
  assert.equal(lost.lost, true);
  assert.equal(lost.chapterComplete, false);
  assert.equal(s.adventure.progress.qinglan, 2);
  assert.equal(s.adventure.clears, 0);
  assert.equal(s.adventure.wins, 0);
  assert.equal(s.adventure.attempts, 1);
  assert.equal(s.qi, 50);
  assert.equal(s.herbs, 4);
  assert.equal(lost.reward, null);
  const again = Game.challengeAdventure(s, "qinglan", T0);
  assert.deepEqual(again.rounds, lost.rounds, "属性不变时，再战结局与过程不变");
  assert.equal(s.adventure.attempts, 2);

  const hero = referenceFighter(1, "swordbone");
  hero.qi = 0; hero.herbs = 0; hero.stones = 0;
  const rewards = [];
  for (let i = 0; i < 3; i++) {
    const beforeQi = hero.qi, beforeHerbs = hero.herbs, beforeStones = hero.stones;
    const res = Game.challengeAdventure(hero, "qinglan", T0);
    assert.equal(res.ok, true);
    assert.equal(res.win, true, "剑骨 + 均衡加点应能通过第 " + (i + 1) + " 战");
    assert.equal(res.index, i);
    assert.equal(res.rounds.length > 0, true);
    assert.equal(hero.adventure.progress.qinglan, i + 1);
    assert.deepEqual(res.huntLoot, { stones: 10, qi: 15 }, "每次猎杀获胜都发本地点战利品");
    assert.equal(hero.qi, beforeQi + 15 + (i === 2 ? 120 : 0), "守关首通在战利品之外另发 120 灵气");
    assert.equal(hero.stones, beforeStones + 10 + (i === 2 ? 40 : 0), "守关首通另发 40 灵石");
    if (i < 2) {
      assert.equal(res.reward, null, "前两战不发首通奖励");
      assert.equal(hero.herbs, beforeHerbs);
    } else {
      rewards.push(res);
    }
  }
  const final = rewards[0];
  assert.equal(final.chapterComplete, true);
  assert.deepEqual(final.reward, { qi: 120, herbs: 3, attrPoints: 1, stones: 40 });
  assert.equal(hero.adventure.progress.qinglan, 3);
  assert.equal(hero.adventure.clears, 1);
  assert.equal(hero.adventure.wins, 3);
  assert.equal(hero.adventure.attempts, 3);
  assert.ok(hero.qi >= 165, "三战战利品 45 + 首通灵气 120（若途中遇机缘只会更多）");
  assert.ok(hero.stones >= 70, "三战灵石 30 + 首通灵石 40");
  assert.ok(hero.herbs >= 3);
  assert.ok(hero.attrs.free >= 1, "首通属性点已发放");
  assert.ok(hero.attrEarned >= Game.attrPointsByRealm(1) + 1);
  assert.equal(final.endingText, ADVENTURE_BY_ID.qinglan.outro);
  assert.equal(hero.journal[0].title, "了结 · 青岚狐影");
  assert.equal(hero.journal[0].type, "adventure");
  assert.equal(Game.getAdventureStatus(hero, "qinglan").completed, true);
  assert.equal(Game.getAdventureStatus(hero, "qinglan").canHunt, true, "已了结的历练地仍可狩猎");
  const extra = Game.challengeAdventure(hero, "qinglan", T0);
  assert.equal(extra.ok, true);
  assert.equal(extra.huntingGround, true);
  assert.equal(extra.chapterComplete, false, "已了结地点再狩猎不会重复首通");
  assert.equal(extra.reward, null);
  assert.equal(hero.adventure.clears, 1);
  assert.equal(hero.adventure.progress.qinglan, 3);
});

test("宗门大比：炼气三层起逐擂夺魁，首夺魁得称号与属性点", () => {
  assert.equal(SECT_TIERS.length, 5);
  const locked = Game.createState(T0);
  locked.traits.chosen = true; locked.traits.id = "swordbone";
  assert.equal(Game.getSectStatus(locked, "waimen").lockedReason, "realm");
  locked.realm = 2;
  assert.equal(Game.getSectStatus(locked, "waimen").canChallenge, true);
  assert.equal(Game.getSectStatus(locked, "neimen").lockedReason, "realm");
  locked.realm = 5;
  assert.equal(Game.getSectStatus(locked, "neimen").lockedReason, "previous");
  assert.equal(Game.challengeSect(locked, "neimen", T0).reason, "previous");
  assert.equal(Game.challengeSect(locked, "nope", T0).reason, "unknown");

  const hero = referenceFighter(2, "swordbone");
  hero.qi = 0; hero.herbs = 0;
  for (let i = 0; i < 3; i++) {
    const res = Game.challengeSect(hero, "waimen", T0);
    assert.equal(res.ok, true);
    assert.equal(res.win, true, "外门第 " + (i + 1) + " 场应胜");
    assert.equal(hero.sect.progress.waimen, i + 1);
    if (i < 2) {
      assert.equal(res.tierComplete, false);
      assert.equal(res.reward, null);
      assert.equal(Game.getPlayerTitle(hero), "无名散修");
    } else {
      assert.equal(res.tierComplete, true);
      assert.equal(res.newTitle, "外门魁首");
      assert.deepEqual(res.reward, { qi: 150, herbs: 2, attrPoints: 1, stones: 0 });
      assert.equal(res.endingText, SECT_BY_ID.waimen.outro);
    }
  }
  assert.equal(hero.sect.clears, 1);
  assert.equal(hero.sect.wins, 3);
  assert.equal(hero.sect.attempts, 3);
  assert.equal(hero.qi, 150);
  assert.equal(hero.herbs, 2);
  assert.equal(hero.attrs.free, 1);
  assert.equal(hero.attrEarned, Game.attrPointsByRealm(2) + 1);
  assert.equal(Game.getPlayerTitle(hero), "外门魁首");
  assert.equal(hero.journal[0].title, "夺魁 · 外门魁首");
  assert.equal(Game.getSectStatus(hero, "waimen").completed, true);
  assert.equal(Game.challengeSect(hero, "waimen", T0).reason, "done");

  hero.realm = 5;
  assert.equal(Game.getSectStatus(hero, "neimen").canChallenge, true);
  assert.equal(Game.getSectStatus(hero, "neimen").lockedReason, null);
  assert.equal(Game.getPlayerTitle(hero), "外门魁首", "未夺新魁，称号不变");
});

test("旧档迁移：无新字段的 v1 存档补发属性点并要求补选词条", () => {
  const old = Game.createState(T0);
  old.realm = 5;
  old.qi = 500;
  old.cultivation = 0;
  old.journal = [{ type: "realm", title: "破境 · 炼气六层", text: "一呼一吸", at: T0 }];
  delete old.attrs;
  delete old.attrEarned;
  delete old.traits;
  delete old.adventure;
  delete old.sect;
  const loaded = Game.load(JSON.stringify(old), T0 + 5000);
  assert.equal(loaded.realm, 5);
  assert.equal(loaded.attrs.free, Game.attrPointsByRealm(5));
  assert.equal(loaded.attrEarned, Game.attrPointsByRealm(5));
  assert.equal(sum(loaded.attrs), 0);
  assert.equal(loaded.traits.chosen, false);
  assert.equal(loaded.traits.id, null);
  assert.equal(loaded.traits.offered.length, 3);
  assert.equal(new Set(loaded.traits.offered).size, 3);
  assert.ok(loaded.traits.offered.every((id) => !!TRAIT_BY_ID[id]));
  assert.deepEqual(loaded.adventure.progress, { qinglan: 0, heishui: 0, jianzhong: 0, yunmeng: 0, guixu: 0, tianmen: 0 });
  assert.deepEqual(loaded.sect.progress, { waimen: 0, neimen: 0, zhenzhuan: 0, shouxi: 0, zhanglao: 0 });

  // 补选词条后，属性点仍可分配。
  const chosen = Game.confirmOrigin(loaded, loaded.traits.offered[0], { physique: 2 }, T0 + 6000);
  assert.equal(chosen.ok, true);
  assert.equal(loaded.attrs.free, Game.attrPointsByRealm(5) - 2);
  const reloaded = Game.load(JSON.stringify(loaded), T0 + 7000);
  assert.equal(reloaded.traits.chosen, true);
  assert.equal(reloaded.traits.id, loaded.traits.id);
  assert.equal(reloaded.attrs.physique, 2);
});

test("新存档字段可完整往返，非法数据会被清洗", () => {
  const s = referenceFighter(7, "huigen");
  s.attrs.free = 2;
  s.attrEarned = Game.attrPointsByRealm(7) + 2;
  s.adventure.progress.qinglan = 3;
  s.adventure.progress.heishui = 1;
  s.adventure.clears = 1; s.adventure.wins = 4; s.adventure.attempts = 5;
  s.sect.progress.waimen = 3;
  s.sect.clears = 1; s.sect.wins = 3; s.sect.attempts = 3;
  s.journal = [{ type: "adventure", kicker: "山外除祟", title: "了结 · 青岚狐影", text: "狐影散尽", at: T0 }];
  const loaded = Game.load(JSON.stringify(s), T0 + 1000);
  assert.deepEqual(loaded.attrs, s.attrs);
  assert.equal(loaded.attrEarned, s.attrEarned);
  assert.deepEqual(loaded.traits, s.traits);
  assert.deepEqual(loaded.adventure, s.adventure);
  assert.deepEqual(loaded.sect, s.sect);
  assert.equal(loaded.journal[0].title, "了结 · 青岚狐影");

  const dirty = Game.load(JSON.stringify({
    realm: 6,
    attrEarned: 1,
    attrs: { free: 9999, physique: -5, spirit: 3.8, sense: "x", agility: 1e20 },
    traits: { chosen: true, id: "evil-trait", offered: ["swordbone", "swordbone", "nope", 7] },
    adventure: { progress: { qinglan: 99, heishui: -4, jianzhong: "x" }, attempts: -1, wins: 3.9, clears: 999 },
    sect: { progress: { waimen: 99, neimen: -4, zhanglao: 2.2 }, attempts: 5.9, wins: "x", clears: -2 }
  }), T0 + 1000);
  assert.equal(dirty.attrs.physique, 0);
  assert.equal(dirty.attrs.spirit, 3);
  assert.equal(dirty.attrs.sense, 0);
  assert.equal(dirty.attrs.agility <= 100000, true);
  assert.equal(dirty.attrEarned, Game.attrPointsByRealm(6), "属性点总得不低于境界基础");
  assert.ok(dirty.attrs.free <= Math.max(0, dirty.attrEarned - sum(dirty.attrs)), "未分配点不得超过总得减去已分配");
  assert.equal(dirty.traits.chosen, false, "未知词条视为未择");
  assert.equal(dirty.traits.id, null);
  assert.equal(dirty.traits.offered.length, 3);
  assert.equal(new Set(dirty.traits.offered).size, 3);
  assert.ok(dirty.traits.offered.every((id) => !!TRAIT_BY_ID[id]));
  assert.equal(dirty.adventure.progress.qinglan, 3);
  assert.equal(dirty.adventure.progress.heishui, 0);
  assert.equal(dirty.adventure.progress.jianzhong, 0);
  assert.equal(dirty.adventure.attempts, 0);
  assert.equal(dirty.adventure.wins, 3);
  assert.equal(dirty.adventure.clears, 6);
  assert.equal(dirty.sect.progress.waimen, 3);
  assert.equal(dirty.sect.progress.neimen, 0);
  assert.equal(dirty.sect.progress.zhanglao, 2);
  assert.equal(dirty.sect.attempts, 5);
  assert.equal(dirty.sect.wins, 0);
  assert.equal(dirty.sect.clears, 0);
  assert.equal(Game.getPlayerTitle(dirty), "外门魁首");
});

test("内容完整：六卷各三战、五座擂台各三场、敌人与奖励数据齐全", () => {
  assert.equal(ADVENTURES.length, 6);
  assert.equal(SECT_TIERS.length, 5);
  assert.equal(new Set(ADVENTURES.map((c) => c.id)).size, 6);
  let prevUnlock = -1;
  ADVENTURES.forEach((chapter, index) => {
    assert.equal(chapter.encounters.length, 3);
    assert.ok(chapter.unlockStage > prevUnlock);
    prevUnlock = chapter.unlockStage;
    assert.equal(chapter.requires, index === 0 ? null : ADVENTURES[index - 1].id);
    assert.ok(chapter.title && chapter.intro && chapter.outro && chapter.clearTitle && chapter.subtitle && chapter.volume);
    assert.equal(chapter.reward.attrPoints, 1);
    assert.ok(chapter.reward.qi > 0 && chapter.reward.herbs > 0);
    chapter.encounters.forEach((enc) => {
      assert.ok(enc.name && enc.title && enc.story && enc.victory);
      assert.ok(enc.hp > 0 && enc.attack > 0 && enc.defense >= 0);
      assert.ok(enc.dodge >= 0 && enc.dodge <= 0.2);
    });
  });
  assert.equal(ADVENTURES[5].unlockStage, 16);
  let prevSectUnlock = -1;
  SECT_TIERS.forEach((tier, index) => {
    assert.equal(tier.opponents.length, 3);
    assert.ok(tier.unlockStage > prevSectUnlock);
    prevSectUnlock = tier.unlockStage;
    assert.equal(tier.requires, index === 0 ? null : SECT_TIERS[index - 1].id);
    assert.ok(tier.name && tier.title && tier.intro && tier.outro);
    assert.equal(tier.reward.attrPoints, 1);
    assert.ok(tier.reward.qi > 0 && tier.reward.herbs > 0);
    tier.opponents.forEach((opp) => {
      assert.ok(opp.name && opp.title && opp.story && opp.victory);
      assert.ok(opp.hp > 0 && opp.attack > 0 && opp.defense >= 0);
      assert.ok(opp.dodge >= 0 && opp.dodge <= 0.2);
    });
  });
  for (const key of Object.keys(ATTRS)) assert.ok(ATTRS[key].name && ATTRS[key].per && ATTRS[key].short);
  assert.equal(ATTR_KEYS.length, 4);
});

test("战斗节奏护栏：同境界均衡加点、无词条通关率不低于 75%，剑骨更高", () => {
  const samples = 150;
  let worst = 1;
  let worstName = "";
  const check = (realm, enemy, label, traitId, floor) => {
    const player = Game.getCombatStats(referenceFighter(realm, traitId));
    let wins = 0;
    for (let i = 0; i < samples; i++) {
      if (Game.resolveBattle(player, enemy, 1013904223 + i * 2654435761).win) wins++;
    }
    const rate = wins / samples;
    if (traitId === null && rate < worst) { worst = rate; worstName = label + "：" + enemy.name; }
    assert.ok(rate >= floor, `${traitId || "无词条"} / ${label} / ${enemy.name} 通关率 ${(rate * 100).toFixed(0)}% 应 ≥ ${(floor * 100).toFixed(0)}%`);
  };
  for (const chapter of ADVENTURES) {
    const boss = chapter.encounters[chapter.encounters.length - 1];
    const normal = chapter.encounters[0];
    check(chapter.unlockStage, normal, chapter.id, null, 0.85);
    check(chapter.unlockStage, boss, chapter.id, null, 0.75);
    check(chapter.unlockStage, boss, chapter.id, "swordbone", 0.85);
  }
  for (const tier of SECT_TIERS) {
    const boss = tier.opponents[tier.opponents.length - 1];
    check(tier.unlockStage, boss, tier.id, null, 0.75);
    check(tier.unlockStage, boss, tier.id, "swordbone", 0.85);
  }
  assert.ok(worst >= 0.75, "无词条均衡通关率下限：" + worstName + " " + worst);
});
