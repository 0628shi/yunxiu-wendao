"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const {
  Game, REALMS, ADVENTURES, ADVENTURE_BY_ID, ADVENTURE_WILDS, SECT_TIERS,
  ARTS, ART_BY_ID, ART_SLOTS, ART_BY_CHAPTER,
  TREASURES, TREASURE_BY_ID, TREASURE_SLOT_KEYS, TREASURE_SLOT_LABELS, TREASURE_BY_CHAPTER, TREASURE_BY_SECT,
  COMMON_TREASURE_IDS, ATTR_KEYS, UPGRADE_KEYS
} = engine;

const T0 = 1_800_000_000_000;
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-8), `${a} ≈ ${b}`);

// 均衡加点的参考修士；Game.load 会让它补齐已满足条件的术法，也能清除旧版本缺省字段。
function makeHero(realm, traitId) {
  const state = Game.createState(T0);
  state.traits.chosen = !!traitId;
  state.traits.id = traitId || null;
  state.realm = realm;
  const total = Game.attrPointsByRealm(realm);
  state.attrEarned = total;
  state.attrs = { free: 0, physique: 0, spirit: 0, sense: 0, agility: 0 };
  for (let i = 0; i < total; i++) state.attrs[ATTR_KEYS[i % ATTR_KEYS.length]] += 1;
  state.lastTick = T0;
  return Game.load(JSON.parse(JSON.stringify(state)), T0);
}

function wildNames(chapterId) {
  return Game.getWildPool(ADVENTURE_BY_ID[chapterId]).map((e) => e.name);
}

test("内容完整性：七门术法、十三件宝物、六卷野生遭遇", () => {
  assert.equal(ARTS.length, 7);
  assert.equal(ART_SLOTS, 2);
  assert.equal(new Set(ARTS.map((a) => a.id)).size, ARTS.length);
  const kinds = ["strike", "heal", "guard", "pierce", "weaken"];
  for (const art of ARTS) {
    for (const key of ["name", "glyph", "kind", "sourceLabel", "desc", "flavor"]) assert.ok(art[key], `${art.id} 缺 ${key}`);
    assert.equal(ART_BY_ID[art.id], art);
    assert.ok(Number.isFinite(art.effect.every) && art.effect.every >= 2, art.id + " 应有合法触发间隔");
    assert.ok(kinds.includes(art.effect.kind), art.id + " 的术法效果类型未知");
    if (art.source.type === "realm") assert.ok(Number.isInteger(art.source.stage) && REALMS[art.source.stage]);
    else {
      assert.equal(art.source.type, "adventure");
      assert.ok(ADVENTURE_BY_ID[art.source.chapter], art.id + " 的来源章节不存在");
      assert.equal(ART_BY_CHAPTER[art.source.chapter], art.id, "每卷应恰有一门术法奖励");
      assert.ok(ADVENTURE_WILDS[art.source.chapter] !== undefined);
    }
    assert.ok(["术法", "神通"].includes(art.kind));
  }
  assert.equal(new Set(ARTS.map((a) => a.effect.kind)).size, kinds.length, "五种术法效果都应有实例");

  const allowBonuses = ["atkPct", "hpPct", "defenseFlat", "critAdd", "critDmgAdd", "dodgeAdd", "qiPct", "cultPct", "gardenYieldAdd", "spellPct", "regenPct"];
  assert.equal(TREASURES.length, 13);
  assert.equal(new Set(TREASURES.map((t) => t.id)).size, TREASURES.length);
  for (const slot of TREASURE_SLOT_KEYS) assert.ok(TREASURE_SLOT_LABELS[slot]);
  for (const item of TREASURES) {
    for (const key of ["name", "glyph", "rarity", "desc", "flavor"]) assert.ok(item[key], `${item.id} 缺 ${key}`);
    assert.ok(TREASURE_SLOT_KEYS.includes(item.slot), item.id + " 的佩位未知");
    assert.ok(item.bonus && Object.keys(item.bonus).length > 0, item.id + " 应有宝物效果");
    for (const [key, value] of Object.entries(item.bonus)) {
      assert.ok(allowBonuses.includes(key), `${item.id} 有未知效果 ${key}`);
      assert.ok(typeof value === "number" && value > 0, `${item.id}.${key} 应为正数`);
    }
    assert.equal(TREASURE_BY_ID[item.id], item);
  }
  assert.equal(COMMON_TREASURE_IDS.length, 2);
  for (const id of COMMON_TREASURE_IDS) assert.equal(TREASURE_BY_ID[id].common, true);
  for (const chapter of ADVENTURES) {
    const tid = TREASURE_BY_CHAPTER[chapter.id];
    assert.ok(tid && TREASURE_BY_ID[tid], chapter.id + " 应有首通宝物");
    const wilds = ADVENTURE_WILDS[chapter.id];
    assert.ok(Array.isArray(wilds) && wilds.length >= 1, chapter.id + " 应有额外野生遭遇");
    const pool = Game.getWildPool(chapter);
    assert.equal(pool.length, chapter.encounters.length - 1 + wilds.length);
    const boss = chapter.encounters[chapter.encounters.length - 1];
    assert.equal(new Set(pool.map((e) => e.name)).size, pool.length, chapter.id + " 野生遭遇名称应互不重复");
    assert.ok(pool.every((e) => e.name !== boss.name), chapter.id + " 守关者不应出现在野生池");
    for (const enemy of pool.concat([boss])) {
      for (const key of ["name", "title", "story", "victory"]) assert.ok(enemy[key], `${chapter.id}/${enemy.name} 缺 ${key}`);
      assert.ok(enemy.hp > 0 && enemy.attack > 0 && enemy.defense >= 0 && enemy.dodge >= 0 && enemy.dodge < 1);
    }
  }
  for (const tier of SECT_TIERS) {
    const tid = TREASURE_BY_SECT[tier.id];
    assert.ok(tid && TREASURE_BY_ID[tid], tier.id + " 应有夺魁宝物");
  }
  const sources = new Set(Object.values(TREASURE_BY_CHAPTER).concat(Object.values(TREASURE_BY_SECT), COMMON_TREASURE_IDS));
  assert.equal(sources.size, TREASURES.length, "每件宝物都应有来源（首通、夺魁或凡品掉落）");
});

test("随机遇怪：前两次只从野生池随机，第三次必遇守关者", () => {
  const s = makeHero(1, "swordbone");
  assert.equal(Game.getAdventureStatus(s, "qinglan").canChallenge, true);
  const pool = wildNames("qinglan");
  const seen = new Set();
  for (let i = 0; i < 24; i++) {
    const found = Game.exploreAdventure(s, "qinglan", T0 + 100 + i * 37);
    assert.equal(found.ok, true);
    assert.equal(found.boss, false, "前两胜的探寻不应遇守关者");
    assert.ok(pool.includes(found.encounter.name), "应随机到本卷野生池中的妖物");
    seen.add(found.encounter.name);
    assert.equal(found.progress, 0);
    assert.equal(found.total, 3);
    assert.equal(found.enemy.name, found.encounter.name);
    assert.equal(found.arts.length, 1, "遇怪预览应带上已运转的术法");
    assert.equal(s.adventure.progress.qinglan, 0, "仅是遇怪，不推进进度");
    assert.equal(s.adventure.attempts, 0, "还未出手，不算斗法尝试");
    assert.equal(s.adventure.wins, 0);
  }
  assert.ok(seen.size >= 2, "多次探寻应随机出现不同妖物");
  assert.equal(s.adventure.explorations, 24);
  assert.equal(s.adventure.flees, 0);
  assert.equal(s.journal.filter((j) => j.kicker === "山外除祟").length, 0);

  s.adventure.progress.qinglan = 2;
  const boss = Game.exploreAdventure(s, "qinglan", T0 + 9000);
  assert.equal(boss.boss, true);
  assert.equal(boss.encounter.name, ADVENTURE_BY_ID.qinglan.encounters[2].name);
  assert.equal(s.adventure.attempts, 0);
  s.adventure.progress.qinglan = 3;
  assert.equal(Game.exploreAdventure(s, "qinglan", T0 + 9001).reason, "done");

  const low = makeHero(1, "swordbone");
  const locked = Game.exploreAdventure(low, "heishui", T0);
  assert.equal(locked.reason, "realm");
  assert.equal(locked.unlockStage, ADVENTURE_BY_ID.heishui.unlockStage);
  assert.equal(s.adventure.explorations, 25, "被境界拦下不应增加探寻次数");
  const realmFour = makeHero(4, "swordbone");
  assert.equal(Game.exploreAdventure(realmFour, "heishui", T0).reason, "previous", "需先了结前一卷");
  assert.equal(Game.exploreAdventure(realmFour, "nope", T0).reason, "unknown");
});

test("攻击与逃跑：逃跑不扣资源、不推进；非法遭遇或越级挑战守关者被拒", () => {
  const s = makeHero(1, "swordbone");
  s.qi = 100;
  s.herbs = 5;
  const beforeQi = s.qi;
  const beforeArts = JSON.stringify(s.arts);
  const beforeJournal = s.journal.length;
  const found = Game.exploreAdventure(s, "qinglan", T0 + 10);
  assert.equal(found.ok, true);
  const fled = Game.fleeAdventure(s, "qinglan", T0 + 11);
  assert.equal(fled.ok, true);
  assert.equal(fled.flees, 1);
  assert.equal(s.adventure.flees, 1);
  assert.equal(s.adventure.progress.qinglan, 0, "逃跑不推进进度");
  assert.equal(s.adventure.wins, 0);
  assert.equal(s.adventure.attempts, 0, "逃跑不算斗法");
  assert.equal(s.adventure.explorations, 1);
  assert.equal(s.herbs, 5, "逃跑不扣灵草");
  assert.ok(s.qi >= beforeQi, "逃跑不扣灵气");
  assert.equal(JSON.stringify(s.arts), beforeArts, "逃跑不影响术法");
  assert.equal(s.journal.length, beforeJournal, "逃跑不写纪事");
  assert.equal(Game.fleeAdventure(s, "nope", T0).reason, "unknown");

  const bossName = ADVENTURE_BY_ID.qinglan.encounters[2].name;
  for (const badName of [bossName, "不存在的妖物", ""]) {
    const bad = Game.fightAdventureEncounter(s, "qinglan", badName, T0 + 12);
    assert.equal(bad.ok, false, "前两次不能直接挑战守关者或伪造遭遇");
    assert.equal(bad.reason, "encounter");
  }
  assert.equal(s.adventure.attempts, 0, "被拒的遭遇不计尝试");

  const wild = Game.exploreAdventure(s, "qinglan", T0 + 13);
  const fight = Game.fightAdventureEncounter(s, "qinglan", wild.encounter.name, T0 + 14);
  assert.equal(fight.ok, true);
  assert.equal(fight.win, true, "均衡剑骨修士应能取胜普通野生妖物");
  assert.equal(s.adventure.progress.qinglan, 1);
  assert.equal(s.adventure.wins, 1);
  assert.equal(s.adventure.attempts, 1);
  assert.equal(s.adventure.flees, 1, "此前逃跑计数保留");
  assert.ok(fight.rounds.length > 0);
  assert.equal(fight.enemyHp, 0);
  assert.ok(fight.rounds.some((line) => /引气剑诀/.test(line.text)), "应自动运转已悟得的引气剑诀");

  s.adventure.progress.qinglan = 2;
  const bossFound = Game.exploreAdventure(s, "qinglan", T0 + 15);
  assert.equal(bossFound.boss, true);
  const cleared = Game.fightAdventureEncounter(s, "qinglan", bossFound.encounter.name, T0 + 16);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.win, true);
  assert.equal(cleared.chapterComplete, true);
  assert.equal(s.adventure.progress.qinglan, 3);
  assert.equal(s.adventure.clears, 1);
  assert.equal(s.attrs.free, 1, "首通仍发放 1 点属性点");
  assert.ok(cleared.newArts.some((a) => a.id === "spring_heal"));
  assert.deepEqual(s.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(cleared.newTreasures.map((t) => t.id), ["redfox_tassel"]);
  assert.ok(s.treasures.owned.includes("redfox_tassel"));
  assert.ok(s.treasures.equipped.accessory === "redfox_tassel" || s.treasures.equipped.accessory === "spirit_seal",
    "饰物栏为空时赤狐尾穗自动装备；若先有聚灵小印掉落，则不会强行替换");
  assert.equal(s.journal[0].title, "了结 · 青岚狐影");
});

test("掉落与保底：凡品宝物第五次必得，首通必得卷内宝物，夺魁必得宗门宝物", () => {
  const s = makeHero(1, "swordbone");
  const drops = [];
  for (let i = 0; i < 10; i++) {
    s.adventure.progress.qinglan = 0;
    const res = Game.challengeAdventure(s, "qinglan", T0 + 1000 + i * 1000);
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    for (const item of res.newTreasures) drops.push(item.id);
  }
  assert.deepEqual(s.treasures.owned.slice().sort(), COMMON_TREASURE_IDS.slice().sort(), "10 次普通胜利应通过保底集齐两件凡品宝物");
  assert.equal(drops.length, 2);
  assert.equal(new Set(drops).size, 2, "已经拥有的宝物不应重复掉落");
  assert.equal(s.adventure.clears, 0, "仅重置了进度，不应发首通奖励");
  assert.equal(s.adventure.wins, 10);
  assert.equal(s.treasures.dropPity, 0, "最后一次保底后计数归零");
  for (const item of s.treasures.owned) assert.ok(TREASURE_BY_ID[item].common && s.treasures.equipped[TREASURE_BY_ID[item].slot] === item, "新得凡品宝物应自动填入空余佩位");

  const boss = makeHero(1, "swordbone");
  boss.adventure.progress.qinglan = 2;
  const found = Game.exploreAdventure(boss, "qinglan", T0 + 50000);
  const res = Game.fightAdventureEncounter(boss, "qinglan", found.encounter.name, T0 + 50001);
  assert.equal(res.chapterComplete, true);
  assert.deepEqual(res.newArts.map((a) => a.id), ["spring_heal"]);
  assert.deepEqual(res.newTreasures.map((t) => t.id), ["redfox_tassel"]);
  assert.deepEqual(boss.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(boss.arts.equipped, ["qi_blade", "spring_heal"]);
  assert.equal(boss.treasures.equipped.accessory, "redfox_tassel");
  assert.equal(boss.journal[0].title, "了结 · 青岚狐影");
  assert.ok(res.newArts.every((a) => a.id !== "qi_blade"), "已悟得的术法不应在首通时重复发放");

  const sect = makeHero(2, "swordbone");
  for (let i = 0; i < 3; i++) {
    const duel = Game.challengeSect(sect, "waimen", T0 + 60000 + i * 10);
    assert.equal(duel.ok, true);
    assert.equal(duel.win, true);
    if (i < 2) assert.equal(duel.newTreasures.length, 0);
    else {
      assert.equal(duel.newTitle, "外门魁首");
      assert.deepEqual(duel.newTreasures.map((t) => t.id), ["outer_jade_token"]);
    }
  }
  assert.equal(sect.treasures.equipped.accessory, "outer_jade_token", "空余佩位应自动装备宗门宝物");
  assert.deepEqual(sect.treasures.owned, ["outer_jade_token"]);
  assert.equal(sect.journal[0].title, "夺魁 · 外门魁首");
});

test("术法领悟与装配：破境/首通自动习得，只自动填充两个位置，可收功更换", () => {
  const s = Game.createState(T0);
  s.traits.offered = ["swordbone", "daoti", "huigen"];
  assert.equal(Game.confirmOrigin(s, "swordbone", {}, T0).ok, true);
  s.cultivation = 24;
  const br = Game.breakthrough(s, T0 + 1);
  assert.equal(br.ok, true);
  assert.deepEqual(br.newArts.map((a) => a.id), ["qi_blade"], "首次破入炼气二层应悟得引气剑诀");
  assert.deepEqual(s.arts.learned, ["qi_blade"]);
  assert.deepEqual(s.arts.equipped, ["qi_blade"]);
  assert.equal(s.journal[0].title, "破境 · 炼气二层");
  assert.ok(s.journal.some((j) => j.type === "art" && j.title === "悟法 · 引气剑诀"));
  for (let i = 0; i < 7; i++) assert.equal(Game.allocateAttr(s, ATTR_KEYS[i % 4], 1).ok, true);
  s.adventure.progress.qinglan = 2;
  const boss = Game.exploreAdventure(s, "qinglan", T0 + 2);
  const won = Game.fightAdventureEncounter(s, "qinglan", boss.encounter.name, T0 + 3);
  assert.equal(won.win, true);
  assert.deepEqual(s.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(s.arts.equipped, ["qi_blade", "spring_heal"]);

  s.adventure.progress.heishui = 3;
  const newly = Game.syncLearnedArts(s, T0 + 4, true);
  assert.deepEqual(newly.map((a) => a.id), ["tortoise_guard"]);
  assert.deepEqual(s.arts.learned, ["qi_blade", "spring_heal", "tortoise_guard"]);
  assert.deepEqual(s.arts.equipped, ["qi_blade", "spring_heal"], "栏位已满时新悟得的术法不自动运转");
  assert.equal(s.journal[0].title, "悟法 · 玄龟护体诀");

  assert.equal(Game.toggleArt(s, "star_sword").reason, "locked");
  assert.equal(Game.toggleArt(s, "nope").reason, "unknown");
  let res = Game.toggleArt(s, "qi_blade");
  assert.equal(res.ok, true);
  assert.equal(res.equipped, false);
  assert.deepEqual(s.arts.equipped, ["spring_heal"]);
  res = Game.toggleArt(s, "tortoise_guard");
  assert.equal(res.ok, true);
  assert.equal(res.equipped, true);
  assert.deepEqual(s.arts.equipped, ["spring_heal", "tortoise_guard"]);
  res = Game.toggleArt(s, "qi_blade");
  assert.equal(res.ok, false);
  assert.equal(res.reason, "full");
  assert.equal(res.max, ART_SLOTS);
  assert.deepEqual(Game.getEquippedArts(s).map((a) => a.id), ["spring_heal", "tortoise_guard"]);
});

test("功法附加特效：每若干重叠会心/护体/攻击/闪避，并进入斗法面板", () => {
  const s = Game.createState(T0);
  s.realm = 5;
  s.attrs = { free: 0, physique: 4, spirit: 5, sense: 3, agility: 2 };
  s.attrEarned = Game.attrPointsByRealm(5);
  const base = Game.getCombatStats(s);
  assert.deepEqual(Game.getTechniqueBonuses(s), {
    breathing: { every: 5, label: "会心", value: 0 },
    array: { every: 4, label: "护体", value: 0 },
    marrow: { every: 3, label: "攻击", value: 0 },
    turtle: { every: 2, label: "闪避", value: 0 }
  });
  s.upgrades = { breathing: 4, array: 3, marrow: 2, turtle: 1 };
  assert.deepEqual(Object.values(Game.getTechniqueBonuses(s)).map((b) => b.value), [0, 0, 0, 0], "未到下一档不应提前生效");
  s.upgrades = { breathing: 10, array: 8, marrow: 6, turtle: 4 };
  const ms = Game.getTechniqueBonuses(s);
  assert.equal(ms.breathing.value, 0.02);
  assert.equal(ms.array.value, 2);
  assert.equal(ms.marrow.value, 0.04);
  assert.equal(ms.turtle.value, 0.02);
  const cur = Game.getCombatStats(s);
  assert.equal(cur.maxHp, base.maxHp, "功法附加特效不直接增加气血");
  assert.equal(cur.attack, Math.round((12 + 5 * 3 + 5 * 7) * 1.04));
  assert.equal(cur.defense, base.defense + 2);
  close(cur.critChance, base.critChance + 0.02);
  close(cur.dodge, base.dodge + 0.02);
  close(cur.atkPct - base.atkPct, 0.04);

  const capped = Game.createState(T0);
  capped.realm = 5;
  capped.attrs = { free: 0, physique: 0, spirit: 0, sense: 200, agility: 200 };
  capped.upgrades = { breathing: 500, array: 0, marrow: 0, turtle: 500 };
  const c = Game.getCombatStats(capped);
  assert.equal(c.critChance, 0.5, "会心率仍受 50% 上限约束");
  assert.equal(c.dodge, 0.35, "闪避仍受 35% 上限约束");
});

test("宝物：三类佩位、同类替换、卸下与各类效果折算", () => {
  const s = Game.createState(T0);
  s.realm = 2;
  s.attrs = { free: 0, physique: 5, spirit: 5, sense: 5, agility: 5 };
  s.attrEarned = Game.attrPointsByRealm(2);
  const base = Game.getCombatStats(s);
  assert.equal(base.attack, 41);
  assert.equal(base.maxHp, 204);
  assert.equal(base.defense, 10);
  close(base.critChance, 0.08);
  assert.equal(base.critMult, 1.5);

  let given = Game.grantTreasure(s, "broken_sword");
  assert.equal(given.ok, true);
  assert.equal(given.newly, true);
  assert.equal(given.equipped, true);
  assert.equal(s.treasures.equipped.weapon, "broken_sword");
  assert.equal(Game.grantTreasure(s, "broken_sword").newly, false);
  assert.equal(s.treasures.owned.length, 1, "同一件宝物不会重复入库");
  assert.equal(Game.grantTreasure(s, "nope").reason, "unknown");
  let st = Game.getCombatStats(s);
  assert.equal(st.attack, Math.round(41 * 1.1));
  assert.equal(st.spellPct, 0.1);
  close(Game.getTreasureBonuses(s).atkPct, 0.1);

  Game.grantTreasure(s, "blackwater_scale");
  Game.grantTreasure(s, "redfox_tassel");
  assert.equal(s.treasures.equipped.armor, "blackwater_scale");
  assert.equal(s.treasures.equipped.accessory, "redfox_tassel");
  st = Game.getCombatStats(s);
  assert.equal(st.maxHp, Math.round(204 * 1.08));
  assert.equal(st.defense, base.defense + 2);
  close(st.critChance, base.critChance + 0.03);
  assert.equal(st.critMult, 1.6);
  assert.equal(st.spellPct, 0.1);

  Game.grantTreasure(s, "outer_jade_token");
  assert.equal(s.treasures.equipped.accessory, "redfox_tassel", "已有饰物时新宝物不自动替换");
  let toggled = Game.toggleTreasure(s, "outer_jade_token");
  assert.deepEqual({ ok: toggled.ok, equipped: toggled.equipped, slot: toggled.slot, replaced: toggled.replaced },
    { ok: true, equipped: true, slot: "accessory", replaced: "redfox_tassel" });
  assert.equal(s.treasures.equipped.accessory, "outer_jade_token");
  st = Game.getCombatStats(s);
  close(st.critChance, base.critChance + 0.01);
  assert.equal(st.critMult, 1.5, "替换后失去赤狐尾穗的会心伤害");
  assert.equal(st.attack, Math.round(41 * 1.1), "饰物替换不影响法器攻击加成");
  toggled = Game.toggleTreasure(s, "outer_jade_token");
  assert.equal(toggled.equipped, false);
  assert.equal(s.treasures.equipped.accessory, null, "再次点击即卸下");
  toggled = Game.toggleTreasure(s, "blackwater_scale");
  assert.equal(toggled.equipped, false);
  assert.equal(s.treasures.equipped.armor, null);
  assert.equal(Game.toggleTreasure(s, "heart_lamp").reason, "locked", "未拥有的宝物不能装备");
  assert.equal(Game.toggleTreasure(s, "bogus").reason, "unknown");

  // 聚灵小印（灵气 +3%）与问心灯（修为 +5%）分别走灵气与修为乘区。
  const ecoBase = Game.createState(T0);
  ecoBase.realm = 2;
  ecoBase.attrs = { free: 0, physique: 5, spirit: 5, sense: 5, agility: 5 };
  ecoBase.attrEarned = Game.attrPointsByRealm(2);
  const e0 = Game.getEffects(ecoBase);
  Game.grantTreasure(ecoBase, "spirit_seal");
  let e1 = Game.getEffects(ecoBase);
  close(e1.tapQi / e0.tapQi, 1.03);
  close(e1.qiPerSec / e0.qiPerSec, 1.03);
  close(e1.qiPct, 0.03);
  ecoBase.treasures.equipped.accessory = null;
  Game.grantTreasure(ecoBase, "heart_lamp");
  e1 = Game.getEffects(ecoBase);
  close(e1.cultPct, 0.05);
  close(e1.traitCultPct, 0);
  close(e1.cultivationPerSec / e0.cultivationPerSec, 1.05);
  close(e1.tapCultivation / e0.tapCultivation, 1.05);

  // 青竹护符 +1 灵田收成，与青囊传人叠加。
  const garden = Game.createState(T0);
  garden.realm = 1;
  const baseYield = Game.getGardenStats(garden).yieldPerPlot;
  garden.traits.chosen = true;
  garden.traits.id = "qingnang";
  assert.equal(Game.getGardenStats(garden).yieldPerPlot, baseYield + 1);
  Game.grantTreasure(garden, "bamboo_charm");
  assert.equal(Game.getGardenStats(garden).yieldPerPlot, baseYield + 2, "青囊传人与青竹护符的田产加成叠加");
  assert.equal(Game.getGardenStats(garden).nextYieldPerPlot, Game.getGardenStats(garden).yieldPerPlot, "灵田未升级时下一级产量保持当前值");
  assert.equal(Game.getCombatStats(garden).spellPct, 0);
});

test("术法斗法：七门术法自动触发并留下实录，术法威力与回复宝物生效", () => {
  const player = {
    maxHp: 1000, attack: 100, defense: 90, critChance: 0, critMult: 1.5, dodge: 0,
    spellPct: 0.2, regenPct: 0
  };
  const enemy = { name: "木人", hp: 1000, attack: 100, defense: 0, dodge: 0 };
  for (const art of ARTS) {
    const res = Game.resolveBattle(player, enemy, 777, [art]);
    assert.equal(res.win, true, art.name + " 应能触发并取胜");
    assert.ok(res.rounds.some((line) => line.text.includes(art.name)), art.name + " 应留下运转实录");
    assert.ok(res.rounds.some((line) => line.kind === "art" || line.kind === "heal"), art.name + " 应产生术法效果");
    assert.ok(res.rounds.every((line) => Number.isFinite(line.damage) && line.damage >= 0));
  }
  const plain = Game.resolveBattle(player, enemy, 777);
  assert.ok(plain.rounds.every((line) => line.kind !== "art" && line.kind !== "heal"), "未传术法时行为保持旧版");
  assert.ok(plain.rounds.every((line) => !/引气剑诀|青木回春诀/.test(line.text)));

  const blade = Game.resolveBattle(player, enemy, 777, [ART_BY_ID.qi_blade]);
  const bladeLine = blade.rounds.find((line) => line.round === 3 && line.actor === "player" && line.kind === "art");
  assert.ok(bladeLine, "引气剑诀应在第 3 回合触发");
  assert.equal(bladeLine.damage, 172, "100 基础伤害 ×（1 + 0.6 × 1.2 术法威力） = 172");
  assert.match(bladeLine.text, /引气剑诀/);

  const thunder = Game.resolveBattle(player, enemy, 777, [ART_BY_ID.thunder_finger]);
  const thunderLine = thunder.rounds.find((line) => line.round === 4 && /追加 .* 点真实伤害/.test(line.text));
  assert.ok(thunderLine, "惊雷指应在第 4 回合追加真实伤害");
  assert.equal(thunderLine.damage, 108, "100 × 90% ×（1 + 20%） = 108");

  const guard = Game.resolveBattle(player, enemy, 777, [ART_BY_ID.tortoise_guard]);
  const guarded = guard.rounds.find((line) => line.round === 4 && line.actor === "enemy" && line.kind === "hit");
  assert.ok(guarded);
  assert.equal(guarded.damage, 7, "（100 − 90）×（1 − 35%） = 6.5 → 7");
  assert.match(guarded.text, /玄龟灵甲/);

  const weaken = Game.resolveBattle(player, enemy, 777, [ART_BY_ID.mirror_flower]);
  const weakened = weaken.rounds.filter((line) => line.actor === "enemy" && line.kind === "hit" && line.round >= 5 && line.round <= 7);
  assert.deepEqual(weakened.map((line) => line.damage), [8, 8, 10], "镜花水月应削弱接下来两次攻击");
  assert.match(weakened[0].text, /幻相扰敌/);

  const soft = Object.assign({}, player, { defense: 20, regenPct: 0 });
  const hardEnemy = { name: "木人", hp: 2000, attack: 120, defense: 0, dodge: 0 };
  const spring = Game.resolveBattle(soft, hardEnemy, 778, [ART_BY_ID.spring_heal]);
  const springLine = spring.rounds.find((line) => line.round === 4 && line.kind === "heal");
  assert.ok(springLine);
  assert.equal(springLine.damage, 180, "1000 × 15% × 1.2 = 180");
  assert.match(springLine.text, /青木回春诀/);
  const taqing = Game.resolveBattle(soft, hardEnemy, 778, [ART_BY_ID.taqing_heart]);
  const taqingLine = taqing.rounds.find((line) => line.round === 4 && line.kind === "heal");
  assert.equal(taqingLine.damage, 240, "1000 × 20% × 1.2 = 240");
  assert.match(taqingLine.text, /太清问心咒/);

  const regenPlayer = Object.assign({}, player, { defense: 20, regenPct: 0.2 });
  const regen = Game.resolveBattle(regenPlayer, { name: "木人", hp: 500, attack: 120, defense: 0, dodge: 0 }, 779);
  const regenLine = regen.rounds.find((line) => line.round === 1 && line.kind === "heal");
  assert.ok(regenLine, "每回合回复宝物应产生回复实录");
  assert.equal(regenLine.damage, 100, "1000 × 20% = 200，但气血只差 100，按缺口回复");
  assert.match(regenLine.text, /灵蕴流转/);
  const dmgLine = regen.rounds.find((line) => line.round === 2 && line.actor === "enemy");
  assert.equal(dmgLine.damage, 100, "回复后气血回到上限，第二回合伤害仍为 100");
});

test("旧档迁移与清洗：v1.1 存档自动补学术法，宝物缺省为空；异常字段被清洗", () => {
  const old = Game.createState(T0);
  old.version = 2;
  old.traits.chosen = true;
  old.traits.id = "swordbone";
  old.realm = 2;
  old.attrs = { free: 3, physique: 3, spirit: 3, sense: 2, agility: 1 };
  old.attrEarned = 12;
  old.qi = 777;
  old.herbs = 9;
  old.adventure.progress.qinglan = 3;
  old.adventure.clears = 1;
  old.adventure.explorations = 7;
  old.adventure.flees = 2;
  old.sect.progress.waimen = 2;
  delete old.arts;
  delete old.treasures;
  const migrated = Game.load(JSON.parse(JSON.stringify(old)), T0);
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.arts.learned, ["qi_blade", "spring_heal"], "按境界与已了结卷目自动补学术法");
  assert.deepEqual(migrated.arts.equipped, ["qi_blade", "spring_heal"], "旧档无装配信息时填入空余术法栏");
  assert.deepEqual(migrated.treasures, { owned: [], equipped: { weapon: null, armor: null, accessory: null }, dropPity: 0 });
  assert.equal(migrated.realm, 2);
  assert.equal(migrated.qi, 777);
  assert.equal(migrated.herbs, 9);
  assert.deepEqual(migrated.attrs, old.attrs);
  assert.equal(migrated.adventure.progress.qinglan, 3);
  assert.equal(migrated.adventure.explorations, 7);
  assert.equal(migrated.adventure.flees, 2);
  assert.equal(migrated.sect.progress.waimen, 2);
  assert.equal(migrated.traits.id, "swordbone");
  assert.ok(migrated.journal.some((j) => j.type === "art" && j.title === "悟法 · 引气剑诀") === false, "旧档补学不重复写纪事");

  const dirty = Game.createState(T0);
  dirty.version = 2;
  dirty.arts = {
    learned: ["qi_blade", "qi_blade", "bogus", "spring_heal"],
    equipped: ["bogus", "qi_blade", "spring_heal", "qi_blade"]
  };
  dirty.treasures = {
    owned: ["bamboo_charm", "redfox_tassel", "bogus", "bamboo_charm"],
    equipped: { weapon: "redfox_tassel", armor: "bamboo_charm", accessory: "outer_jade_token" },
    dropPity: -99
  };
  dirty.adventure.explorations = -5;
  dirty.adventure.flees = "bad";
  const cleaned = Game.load(JSON.parse(JSON.stringify(dirty)), T0);
  assert.deepEqual(cleaned.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(cleaned.arts.equipped, ["qi_blade", "spring_heal"], "最多两门、去重且须为已习得");
  assert.deepEqual(cleaned.treasures.owned, ["bamboo_charm", "redfox_tassel"]);
  assert.deepEqual(cleaned.treasures.equipped, { weapon: null, armor: "bamboo_charm", accessory: null },
    "错误佩位或未拥有的宝物不会被装备");
  assert.equal(cleaned.treasures.dropPity, 0);
  assert.equal(cleaned.adventure.explorations, 0);
  assert.equal(cleaned.adventure.flees, 0);
  // 重新读档不应不断累加同一件宝物或重复术法。
  const again = Game.load(JSON.parse(JSON.stringify(migrated)), T0 + 10);
  assert.deepEqual(again.arts.learned, migrated.arts.learned);
  assert.deepEqual(again.treasures.owned, migrated.treasures.owned);
});
