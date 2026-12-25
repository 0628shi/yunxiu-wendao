"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const {
  Game, REALMS, MAPS, MAP_BY_ID, SECT_TIERS,
  ARTS, ART_BY_ID, ART_SLOTS, ART_BY_MAP,
  TREASURES, TREASURE_BY_ID, TREASURE_SLOT_KEYS, TREASURE_SLOT_LABELS, TREASURE_BY_MAP, TREASURE_BY_SECT,
  COMMON_TREASURE_IDS, ATTR_KEYS, UPGRADE_KEYS, TREASURE_BY_CONTRIBUTION
} = engine;

const T0 = 1_800_000_000_000;
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-8), `${a} ≈ ${b}`);

function withoutFortunes(fn) {
  const saved = { ...engine.FORTUNE_CHANCE };
  Object.keys(saved).forEach((key) => { engine.FORTUNE_CHANCE[key] = 0; });
  try { return fn(); } finally { Object.assign(engine.FORTUNE_CHANCE, saved); }
}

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

function wildNames(mapId) {
  return Game.getMapPool(MAP_BY_ID[mapId]).map((e) => e.name);
}

test("内容完整性：七门术法、二十二件宝物、六张地图的妖兽池", () => {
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
      assert.equal(art.source.type, "map");
      assert.ok(MAP_BY_ID[art.source.map], art.id + " 的来源地图不存在");
      assert.equal(ART_BY_MAP[art.source.map], art.id, "每张地图应恰有一门术法奖励");
      assert.equal(MAP_BY_ID[art.source.map].monsters.length, 4);
    }
    assert.ok(["术法", "神通"].includes(art.kind));
  }
  assert.equal(new Set(ARTS.map((a) => a.effect.kind)).size, kinds.length, "五种术法效果都应有实例");

  const allowBonuses = ["atkPct", "hpPct", "defenseFlat", "critAdd", "critDmgAdd", "dodgeAdd", "qiPct", "cultPct", "gardenYieldAdd", "spellPct", "regenPct"];
  assert.equal(TREASURES.length, 22);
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
  for (const map of MAPS) {
    const tid = TREASURE_BY_MAP[map.id];
    assert.ok(tid && TREASURE_BY_ID[tid], map.id + " 应有初猎馈赠宝物");
    const pool = Game.getMapPool(map);
    assert.equal(pool.length, 4, map.id + " 的随机妖兽池应有四种");
    assert.equal(new Set(pool.map((e) => e.name)).size, pool.length, map.id + " 妖兽名称应互不重复");
    for (const enemy of pool) {
      for (const key of ["name", "title", "story", "victory"]) assert.ok(enemy[key], `${map.id}/${enemy.name} 缺 ${key}`);
      assert.ok(enemy.hp > 0 && enemy.attack > 0 && enemy.defense >= 0 && enemy.dodge >= 0 && enemy.dodge < 1);
      assert.ok(enemy.level >= map.monsterLevelRange[0] && enemy.level <= map.monsterLevelRange[1]);
    }
  }
  for (const tier of SECT_TIERS) {
    const tid = TREASURE_BY_SECT[tier.id];
    assert.ok(tid && TREASURE_BY_ID[tid], tier.id + " 应有夺魁宝物");
  }
  assert.equal(Object.keys(TREASURE_BY_CONTRIBUTION).length, 5, "贡献阁应有五件独有宝物");
  for (const [id, price] of Object.entries(TREASURE_BY_CONTRIBUTION)) {
    assert.ok(TREASURE_BY_ID[id] && price > 0);
    assert.equal(TREASURE_BY_ID[id].common, undefined, "贡献阁宝物不参与随机掉落");
  }
  assert.equal(engine.FORGE_RECIPES.length, 4, "炼器应有四件可打造宝物");
  for (const recipe of engine.FORGE_RECIPES) {
    assert.ok(TREASURE_BY_ID[recipe.treasureId], "炼器宝物不存在：" + recipe.treasureId);
    assert.equal(engine.FORGE_BY_ID[recipe.id], recipe);
    assert.ok(recipe.unlockStage >= 0 && recipe.unlockStage < REALMS.length);
    assert.ok(recipe.stones > 0 && recipe.herbs > 0);
    assert.equal(TREASURE_BY_ID[recipe.treasureId].common, undefined, "炼器宝物不参与随机掉落");
  }
  const forgeIds = engine.FORGE_RECIPES.map((recipe) => recipe.treasureId);
  const sources = new Set(Object.values(TREASURE_BY_MAP).concat(Object.values(TREASURE_BY_SECT), COMMON_TREASURE_IDS, Object.keys(TREASURE_BY_CONTRIBUTION), forgeIds));
  assert.equal(sources.size, TREASURES.length, "每件宝物都应有来源（地图初猎、夺魁、贡献阁、炼器或凡品掉落）");
  for (const map of MAPS) {
    assert.ok(map.reward.stones > 0, map.id + " 初猎馈赠应奖励灵石");
    assert.ok(engine.HUNT_LOOT[map.id].stones > 0 && engine.SEEK_STONES[map.id] > 0);
  }
});

test("随机遇怪：从地图等级对应的四种妖兽中随机，再无三战/守关者门槛", () => {
  const s = makeHero(1, "swordbone");
  assert.equal(Game.getMapStatus(s, "qinglan").canHunt, true);
  const pool = wildNames("qinglan");
  assert.equal(pool.length, 4);
  const seen = new Set();
  for (let i = 0; i < 48; i++) {
    const found = Game.exploreAdventure(s, "qinglan", T0 + 100 + i * 37);
    assert.equal(found.ok, true);
    assert.ok(pool.includes(found.encounter.name), "应随机到本图妖兽池中的妖物");
    seen.add(found.encounter.name);
    assert.equal(found.boss, undefined, "没有守关者概念");
    assert.equal(found.progress, undefined, "没有三战进度");
    assert.equal(found.huntingGround, undefined);
    assert.equal(found.map.id, "qinglan");
    assert.equal(found.mapLevel, 1);
    assert.ok(found.enemy.level >= 1 && found.enemy.level <= 3, "妖兽等级应落在地图等级范围内");
    assert.equal(found.enemy.name, found.encounter.name);
    assert.equal(found.arts.length, 1, "遇怪预览应带上已运转的术法");
    assert.equal(s.adventure.attempts, 0, "还未出手，不算斗法尝试");
    assert.equal(s.adventure.wins, 0);
    assert.equal(s.adventure.gifted.qinglan, false, "仅是遇怪，不发初猎馈赠");
  }
  assert.equal(seen.size, 4, "48 次探寻应已随机遍历本图四种妖兽");
  assert.equal(s.adventure.explorations, 48);
  assert.equal(s.adventure.flees, 0);
  assert.equal(s.journal.filter((j) => j.kicker === "山外初猎").length, 0);

  const low = makeHero(1, "swordbone");
  const locked = Game.exploreAdventure(low, "heishui", T0);
  assert.equal(locked.reason, "realm");
  assert.equal(locked.unlockStage, MAP_BY_ID.heishui.unlockStage);
  assert.equal(s.adventure.explorations, 48, "被境界拦下不应增加探寻次数");
  const realmFour = makeHero(4, "swordbone");
  const high = Game.exploreAdventure(realmFour, "heishui", T0);
  assert.equal(high.ok, true, "只要境界达到即可直接去后面的地图，不看前一图是否初猎");
  assert.ok(high.enemy.level >= 4 && high.enemy.level <= 6);
  assert.equal(high.map.level, 4);
  assert.equal(realmFour.adventure.gifted.heishui, false);
  assert.equal(realmFour.adventure.attempts, 0);
  assert.equal(Game.exploreAdventure(realmFour, "nope", T0).reason, "unknown");
});

test("攻击与逃跑：逃跑不扣资源、不记胜场；伪造遭遇被拒；首次获胜立即发初猎馈赠", () => {
  withoutFortunes(() => {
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
    assert.equal(s.adventure.gifted.qinglan, false, "逃跑不触发初猎馈赠");
    assert.equal(s.adventure.wins, 0);
    assert.equal(s.adventure.attempts, 0, "逃跑不算斗法");
    assert.equal(s.adventure.explorations, 1);
    assert.equal(s.herbs, 5, "逃跑不扣灵草");
    assert.ok(s.qi >= beforeQi, "逃跑不扣灵气");
    assert.equal(JSON.stringify(s.arts), beforeArts, "逃跑不影响术法");
    assert.equal(s.journal.length, beforeJournal, "逃跑不写纪事");
    assert.equal(Game.fleeAdventure(s, "nope", T0).reason, "unknown");

    for (const badName of ["不存在的妖物", ""]) {
      const bad = Game.fightAdventureEncounter(s, "qinglan", badName, T0 + 12);
      assert.equal(bad.ok, false, "伪造的遭遇应被拒");
      assert.equal(bad.reason, "encounter");
    }
    assert.equal(s.adventure.attempts, 0, "被拒的遭遇不计尝试");
    assert.equal(s.adventure.gifted.qinglan, false);

    // 地图妖兽池里任何一只都可以直接遭遇；前 v1.3 的守关者如今也只是四种随机妖兽之一。
    const bossName = "白面狐妖";
    assert.ok(Game.getMapPool(MAP_BY_ID.qinglan).some((enemy) => enemy.name === bossName));
    const wild = Game.exploreAdventure(s, "qinglan", T0 + 13);
    const fight = Game.fightAdventureEncounter(s, "qinglan", bossName, T0 + 14);
    assert.equal(fight.ok, true);
    assert.equal(fight.win, true, "均衡剑骨修士应能取胜白面狐妖（不再需要先打两战）");
    assert.equal(fight.firstHunt, true);
    assert.equal(s.adventure.gifted.qinglan, true, "首次获胜即领该图初猎馈赠");
    assert.equal(s.adventure.wins, 1);
    assert.equal(s.adventure.attempts, 1);
    assert.equal(s.adventure.flees, 1, "此前逃跑计数保留");
    assert.ok(fight.rounds.length > 0);
    assert.equal(fight.enemyHp, 0);
    assert.ok(fight.rounds.some((line) => /引气剑诀/.test(line.text)), "应自动运转已悟得的引气剑诀");
    assert.equal(s.attrs.free, 1, "初猎馈赠发 1 点属性点");
    assert.ok(fight.newArts.some((a) => a.id === "spring_heal"));
    assert.deepEqual(s.arts.learned, ["qi_blade", "spring_heal"]);
    assert.ok(s.treasures.owned.includes("redfox_tassel"));
    assert.equal(s.treasures.equipped.accessory, "redfox_tassel");
    assert.equal(s.journal[0].title, "初猎 · 青岚山");
    assert.ok(wild.ok);

    const second = Game.challengeAdventure(s, "qinglan", T0 + 15);
    assert.equal(second.ok, true);
    assert.equal(second.win, true);
    assert.equal(second.firstHunt, false);
    assert.equal(second.gift, null);
    assert.equal(s.attrs.free, 1, "再次猎杀不重复给属性点");
    assert.equal(s.adventure.wins, 2);
    assert.equal(s.adventure.gifted.qinglan, true);
  });
});

test("掉落与保底：凡品宝物第五次必得，地图初猎必得专属宝物，夺魁必得宗门宝物", () => {
  withoutFortunes(() => {
    const s = makeHero(1, "swordbone");
    s.adventure.gifted.qinglan = true; // 已领初猎馈赠，接下来每次获胜只判凡品掉落
    const drops = [];
    for (let i = 0; i < 10; i++) {
      const res = Game.challengeAdventure(s, "qinglan", T0 + 1000 + i * 1000);
      assert.equal(res.ok, true);
      assert.equal(res.win, true);
      for (const item of res.newTreasures) drops.push(item.id);
    }
    assert.deepEqual(s.treasures.owned.slice().sort(), COMMON_TREASURE_IDS.slice().sort(), "10 次猎杀应通过保底集齐两件凡品宝物");
    assert.equal(drops.length, 2);
    assert.equal(new Set(drops).size, 2, "已经拥有的宝物不应重复掉落");
    assert.equal(s.adventure.gifted.qinglan, true);
    assert.equal(s.adventure.clears, undefined, "没有副本通关计数");
    assert.equal(s.adventure.wins, 10);
    assert.equal(s.treasures.dropPity, 0, "最后一次保底后计数归零");
    for (const item of s.treasures.owned) assert.ok(TREASURE_BY_ID[item].common && s.treasures.equipped[TREASURE_BY_ID[item].slot] === item, "新得凡品宝物应自动填入空余佩位");

    const boss = makeHero(1, "swordbone");
    const found = Game.exploreAdventure(boss, "qinglan", T0 + 50000);
    const res = Game.fightAdventureEncounter(boss, "qinglan", found.encounter.name, T0 + 50001);
    assert.equal(res.firstHunt, true);
    assert.deepEqual(res.newArts.map((a) => a.id), ["spring_heal"], "初猎只补发尚未悟得的地图术法");
    assert.ok(res.newTreasures.some((t) => t.id === "redfox_tassel"), "初猎必得地图专属宝物");
    assert.equal(res.newTreasures[0].id, "redfox_tassel", "地图宝物先发，凡品掉落后排");
    assert.deepEqual(boss.arts.learned, ["qi_blade", "spring_heal"]);
    assert.deepEqual(boss.arts.equipped, ["qi_blade", "spring_heal"]);
    assert.equal(boss.treasures.equipped.accessory, "redfox_tassel");
    assert.equal(boss.journal[0].title, "初猎 · 青岚山");
    assert.ok(res.newArts.every((a) => a.id !== "qi_blade"), "已悟得的术法不应在初猎时重复发放");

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
});

test("术法领悟与装配：破境/地图初猎自动习得，只自动填充两个位置，可收功更换", () => {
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
  let won;
  withoutFortunes(() => {
    won = Game.fightAdventureEncounter(s, "qinglan", "赤尾小狐", T0 + 3);
  });
  assert.equal(won.win, true);
  assert.equal(won.firstHunt, true);
  assert.deepEqual(s.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(s.arts.equipped, ["qi_blade", "spring_heal"]);

  s.adventure.gifted.heishui = true;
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

test("修炼速度：初始为 1，四卷功法线性相加，聚灵阵与词条/宝物同入总速度", () => {
  const s = Game.createState(T0);
  s.realm = 6;
  s.attrs = { free: 0, physique: 4, spirit: 5, sense: 3, agility: 2 };
  s.attrEarned = Game.attrPointsByRealm(6);
  assert.equal(Game.getCultivationSpeed(s), 1, "初始修炼速度为 1");
  const baseEffects = Game.getEffects(s);
  close(baseEffects.cultivationSpeed, 1);
  close(baseEffects.cultivationPerSec, (0.07 + 0.02 * 6) * Math.pow(1.115, 6), 1e-9);
  const baseCombat = Game.getCombatStats(s);

  s.upgrades = { breathing: 3, marrow: 2, turtle: 1, dayan: 1 };
  const technique = 3 * 0.05 + 2 * 0.08 + 1 * 0.12 + 1 * 0.18;
  close(Game.getTechniqueSpeedBonus(s), technique);
  close(Game.getCultivationSpeed(s), 1 + technique);
  const bd = Game.getCultivationBreakdown(s);
  assert.deepEqual({ base: bd.base, technique: bd.technique, formation: bd.formation, trait: bd.trait, treasure: bd.treasure },
    { base: 1, technique, formation: 0, trait: 0, treasure: 0 });
  let eff = Game.getEffects(s);
  close(eff.cultivationSpeed, 1 + technique);
  close(eff.cultivationPerSec, baseEffects.cultivationPerSec * (1 + technique), 1e-9);
  close(eff.tapCultivation, baseEffects.tapCultivation * (1 + technique), 1e-9);
  // 功法只管修炼速度：不再增加攻击、护体、会心、闪避，也不增加聚气。
  assert.deepEqual(Game.getCombatStats(s), baseCombat, "功法不再附带战斗面板效果");
  close(eff.qiPerSec, baseEffects.qiPerSec, 1e-9);
  close(eff.tapQi, baseEffects.tapQi, 1e-9);
  assert.equal(eff.offlineCapSeconds, 4 * 3600);
  close(eff.offlineEfficiency, 0.5);

  s.formation.level = 3;
  close(Game.getFormationBonus(s), 0.6);
  close(Game.getCultivationSpeed(s), 1 + technique + 0.6);
  s.traits.chosen = true;
  s.traits.id = "qingjing";
  close(Game.getCultivationSpeed(s), 1 + technique + 0.6 + 0.05);
  s.treasures.owned = ["sect_crest"];
  s.treasures.equipped.accessory = "sect_crest";
  const total = 1 + technique + 0.6 + 0.05 + 0.05;
  close(Game.getCultivationSpeed(s), total);
  eff = Game.getEffects(s);
  close(eff.cultivationSpeed, total);
  close(eff.cultivationPerSec, baseEffects.cultivationPerSec * total, 1e-9);
  close(eff.tapCultivation, baseEffects.tapCultivation * total, 1e-9);
  // 宝物若只给聚气/会心/田产，则不会改变修炼速度。
  s.treasures.equipped.accessory = null;
  s.treasures.owned = ["spirit_seal"];
  s.treasures.equipped.accessory = "spirit_seal";
  close(Game.getCultivationSpeed(s), 1 + technique + 0.6 + 0.05, 1e-9);
  close(Game.getEffects(s).qiPerSec, baseEffects.qiPerSec * 1.03, 1e-9);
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

test("旧档迁移：v1.2 存档补学术法、聚灵阵转入洞府，灵石/贡献/任务取默认；异常字段被清洗", () => {
  const old = Game.createState(T0);
  old.version = 3;
  old.traits.chosen = true;
  old.traits.id = "swordbone";
  old.realm = 2;
  old.attrs = { free: 3, physique: 3, spirit: 3, sense: 2, agility: 1 };
  old.attrEarned = 12;
  old.qi = 777;
  old.herbs = 9;
  old.upgrades = { breathing: 4, array: 3, marrow: 2, turtle: 2 };
  old.adventure.progress = { qinglan: 3, heishui: 0, jianzhong: 0, yunmeng: 0, guixu: 0, tianmen: 0 };
  delete old.adventure.gifted;
  old.adventure.clears = 1;
  old.adventure.wins = 3;
  old.adventure.explorations = 7;
  old.adventure.flees = 2;
  old.sect.progress.waimen = 3;
  old.sect.wins = 3;
  old.sect.clears = 1;
  for (const key of ["stones", "formation"]) delete old[key];
  for (const key of ["contribution", "earnedContribution", "tasks", "tasksCompleted"]) delete old.sect[key];
  for (const key of ["trainings", "seeks", "fortunes", "trainReadyAt", "seekReadyAt"]) delete old.adventure[key];
  delete old.arts;
  delete old.treasures;
  const migrated = Game.load(JSON.parse(JSON.stringify(old)), T0);
  assert.equal(migrated.version, 6);
  assert.deepEqual(migrated.arts.learned, ["qi_blade", "spring_heal"], "按境界与旧档已完成的地图自动补学术法");
  assert.deepEqual(migrated.arts.equipped, ["qi_blade", "spring_heal"], "旧档无装配信息时填入空余术法栏");
  assert.deepEqual(migrated.treasures, { owned: [], equipped: { weapon: null, armor: null, accessory: null }, dropPity: 0 });
  assert.equal(migrated.realm, 2);
  assert.equal(migrated.qi, 777);
  assert.equal(migrated.herbs, 9);
  assert.deepEqual(migrated.attrs, old.attrs);
  assert.equal(migrated.adventure.gifted.qinglan, true, "旧档已完成的地图视为已领初猎馈赠");
  assert.equal(migrated.adventure.gifted.heishui, false);
  assert.equal(migrated.adventure.progress, undefined);
  assert.equal(migrated.adventure.explorations, 7);
  assert.equal(migrated.adventure.flees, 2);
  assert.equal(migrated.sect.progress.waimen, 3);
  assert.equal(migrated.traits.id, "swordbone");
  // v1.2 的 upgrades.array（聚灵阵功法重数）迁移为洞府聚灵阵阶数，且不再占据功法栏。
  assert.equal(migrated.formation.level, 3, "旧「聚灵阵」重数迁为聚灵阵阶数");
  assert.deepEqual(migrated.upgrades, { breathing: 4, marrow: 2, turtle: 2, dayan: 0 });
  assert.equal(migrated.stones, 0);
  assert.equal(migrated.adventure.trainings, 0);
  assert.equal(migrated.adventure.seeks, 0);
  assert.equal(migrated.adventure.fortunes, 0);
  assert.equal(migrated.adventure.trainReadyAt, 0);
  assert.equal(migrated.sect.contribution, 0);
  assert.equal(migrated.sect.earnedContribution, 3 * engine.SECT_BATTLE_CONTRIBUTION + engine.SECT_TITLE_CONTRIBUTION[0], "旧大比胜场与夺魁按新规则折算累计贡献");
  assert.equal(migrated.sect.tasksCompleted, 0);
  assert.ok(engine.SECT_TASKS.every((task) => migrated.sect.tasks[task.id].active === false && migrated.sect.tasks[task.id].progress === 0));
  assert.equal(Game.getSectRank(migrated).name, "外门弟子", "旧档按折算贡献与夺魁数得到应有品阶");
  assert.ok(migrated.journal.some((j) => j.type === "art" && j.title === "悟法 · 引气剑诀") === false, "旧档补学不重复写纪事");
  close(Game.getCultivationSpeed(migrated), 1 + 4 * 0.05 + 2 * 0.08 + 2 * 0.12 + 3 * 0.2, 1e-9);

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
  dirty.adventure.trainings = -3;
  dirty.adventure.trainReadyAt = -10;
  dirty.adventure.gifted = { qinglan: true, heishui: "yes", bogus: true };
  dirty.stones = -7;
  dirty.formation = { level: 99 };
  dirty.sect.contribution = -4;
  dirty.sect.earnedContribution = -8;
  dirty.sect.tasks = {
    patrol: { active: true, progress: 99 },
    meditate: { active: "yes", progress: 1 },
    bogus: { active: true, progress: 1 }
  };
  const cleaned = Game.load(JSON.parse(JSON.stringify(dirty)), T0);
  assert.deepEqual(cleaned.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(cleaned.arts.equipped, ["qi_blade", "spring_heal"], "最多两门、去重且须为已习得");
  assert.deepEqual(cleaned.treasures.owned, ["bamboo_charm", "redfox_tassel"]);
  assert.deepEqual(cleaned.treasures.equipped, { weapon: null, armor: "bamboo_charm", accessory: null },
    "错误佩位或未拥有的宝物不会被装备");
  assert.equal(cleaned.treasures.dropPity, 0);
  assert.equal(cleaned.adventure.explorations, 0);
  assert.equal(cleaned.adventure.flees, 0);
  assert.equal(cleaned.adventure.trainings, 0);
  assert.equal(cleaned.adventure.trainReadyAt, 0);
  assert.equal(cleaned.adventure.gifted.qinglan, true);
  assert.equal(cleaned.adventure.gifted.heishui, false);
  assert.equal(cleaned.adventure.gifted.tianmen, false);
  assert.equal(cleaned.adventure.gifted.bogus, undefined);
  assert.equal(cleaned.stones, 0);
  assert.equal(cleaned.formation.level, 9, "聚灵阵阶数上限为九阶");
  assert.equal(cleaned.sect.contribution, 0);
  assert.equal(cleaned.sect.earnedContribution, 0);
  assert.equal(cleaned.sect.tasks.patrol.active, true);
  assert.equal(cleaned.sect.tasks.patrol.progress, 2, "任务进度截在该任务目标");
  assert.equal(cleaned.sect.tasks.meditate.active, false);
  assert.equal(cleaned.sect.tasks.meditate.progress, 0);
  assert.equal(cleaned.sect.tasks.bogus, undefined);
  // 重新读档不应不断累加同一件宝物或重复术法。
  const again = Game.load(JSON.parse(JSON.stringify(migrated)), T0 + 10);
  assert.deepEqual(again.arts.learned, migrated.arts.learned);
  assert.deepEqual(again.treasures.owned, migrated.treasures.owned);
  assert.equal(again.formation.level, 3);
});
