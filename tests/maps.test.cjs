"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const { Game, MAPS, MAP_BY_ID, ATTR_KEYS } = engine;

const T0 = 1_800_000_000_000;

function hero(realm, traitId) {
  const s = Game.createState(T0);
  s.traits.chosen = !!traitId;
  s.traits.id = traitId || null;
  s.realm = realm;
  const total = Game.attrPointsByRealm(realm);
  s.attrEarned = total;
  s.attrs = { free: 0, physique: 0, spirit: 0, sense: 0, agility: 0 };
  for (let i = 0; i < total; i++) s.attrs[ATTR_KEYS[i % ATTR_KEYS.length]] += 1;
  s.lastTick = T0;
  return Game.load(JSON.parse(JSON.stringify(s)), T0);
}

function withoutFortunes(fn) {
  const saved = { ...engine.FORTUNE_CHANCE };
  Object.keys(saved).forEach((key) => { engine.FORTUNE_CHANCE[key] = 0; });
  try { return fn(); } finally { Object.assign(engine.FORTUNE_CHANCE, saved); }
}

test("v1.4 地图等级：每图 4 种妖兽、等级落在地图等级到 +2 范围，随机遇怪不越图", () => {
  assert.deepEqual(MAPS.map((map) => map.level), [1, 4, 7, 10, 13, 16]);
  assert.deepEqual(MAPS.map((map) => map.monsterLevelRange), [[1, 3], [4, 6], [7, 9], [10, 12], [13, 15], [16, 18]]);
  for (const map of MAPS) {
    assert.equal(map.monsters.length, 4, map.id);
    assert.equal(Game.getMapPool(map).length, 4);
    for (const enemy of map.monsters) {
      assert.ok(enemy.level >= map.monsterLevelRange[0] && enemy.level <= map.monsterLevelRange[1], map.id + "/" + enemy.name);
    }
  }

  for (const map of MAPS) {
    const s = hero(map.unlockStage, "swordbone");
    const names = new Set(map.monsters.map((enemy) => enemy.name));
    for (let i = 0; i < 32; i++) {
      const found = Game.exploreAdventure(s, map.id, T0 + 300 + i * 17);
      assert.equal(found.ok, true, map.id);
      assert.equal(found.mapId, map.id);
      assert.equal(found.mapLevel, map.level);
      assert.ok(names.has(found.encounter.name), "只能遇见本地图的妖兽：" + found.encounter.name);
      assert.ok(found.enemy.level >= map.level && found.enemy.level <= map.level + 2, "随机到的妖兽等级符合地图等级：" + found.enemy.level);
      assert.equal(found.boss, undefined, "没有守关者");
      assert.equal(found.progress, undefined, "没有三战进度");
    }
    assert.equal(s.adventure.attempts, 0, "只遇怪不出手不计尝试");
    assert.equal(s.adventure.wins, 0);
    assert.equal(s.adventure.gifted[map.id], false);
  }
});

test("v1.4 开放地图：境界够可直接去后面的图，无需先完成前一图；每图可独立初猎", () => {
  withoutFortunes(() => {
    const s = hero(4, "swordbone");
    assert.equal(s.adventure.gifted.qinglan, false);
    assert.equal(Game.getMapStatus(s, "heishui").lockedReason, null, "炼气五层直接解锁黑水泽");
    assert.equal(Game.getMapStatus(s, "heishui").gifted, false);
    const found = Game.exploreAdventure(s, "heishui", T0 + 1);
    assert.equal(found.ok, true);
    const first = Game.fightAdventureEncounter(s, "heishui", found.encounter.name, T0 + 2);
    assert.equal(first.ok, true);
    assert.equal(first.win, true, "不先初猎青岚山也能在黑水泽获胜");
    assert.equal(first.firstHunt, true, "黑水泽的初猎馈赠独立计算");
    assert.equal(s.adventure.gifted.heishui, true);
    assert.equal(s.adventure.gifted.qinglan, false, "青岚山的初猎馈赠仍留在那里");
    assert.ok(first.newArts.some((art) => art.id === "tortoise_guard"));
    assert.ok(first.newTreasures.some((item) => item.id === "blackwater_scale"));
    assert.equal(s.journal[0].title, "初猎 · 黑水泽");
    assert.equal(s.attrs.free, 1, "初猎黑水泽同样给一点属性点");

    // 回头再去青岚山，初猎馈赠仍是单独的、尚未领取的一份。
    const foundBack = Game.exploreAdventure(s, "qinglan", T0 + 3);
    assert.equal(foundBack.ok, true);
    const back = Game.fightAdventureEncounter(s, "qinglan", foundBack.encounter.name, T0 + 4);
    assert.equal(back.win, true);
    assert.equal(back.firstHunt, true);
    assert.equal(s.adventure.gifted.qinglan, true);
    assert.ok(back.newArts.some((art) => art.id === "spring_heal"));
    assert.ok(back.newTreasures.some((item) => item.id === "redfox_tassel"));
    assert.equal(s.attrs.free, 2, "两张图各一份属性点");
    assert.equal(s.arts.learned.length, 3, "引气剑诀 + 两图的初猎术法");
  });
});

test("v1.4 地图初猎馈赠不重复：同一地图再胜只给战利品，战利品与地图等级一致", () => {
  withoutFortunes(() => {
    const s = hero(1, "swordbone");
    const first = Game.challengeAdventure(s, "qinglan", T0 + 20);
    assert.equal(first.win, true);
    assert.equal(first.firstHunt, true);
    const qiAfterFirst = s.qi;
    const stonesAfterFirst = s.stones;
    const freeAfterFirst = s.attrs.free;
    const artsAfterFirst = s.arts.learned.slice();

    for (let i = 0; i < 6; i++) {
      const again = Game.challengeAdventure(s, "qinglan", T0 + 20);
      assert.equal(again.ok, true);
      assert.equal(again.win, true);
      assert.equal(again.firstHunt, false, "第 " + (i + 2) + " 次猎杀不再发初猎馈赠");
      assert.equal(again.gift, null);
      assert.deepEqual(again.huntLoot, { stones: 10, qi: 15 }, "每次猎杀都有本图战利品");
      assert.equal(again.newArts.length, 0);
    }
    assert.equal(s.qi, qiAfterFirst + 6 * 15, "六次再猎只增加战利品灵气");
    assert.equal(s.stones, stonesAfterFirst + 6 * 10, "六次再猎只增加战利品灵石");
    assert.equal(s.attrs.free, freeAfterFirst, "属性点不重复发");
    assert.deepEqual(s.arts.learned, artsAfterFirst, "术法不重复发");
    assert.equal(s.journal.filter((j) => j.type === "adventure" && j.title.startsWith("初猎 · ")).length, 1);
  });
});

test("v1.4 旧档迁移：v1.3 三战完成的地图视为已领初猎，未完成地图保留可再猎；不再写副本进度", () => {
  const s = hero(4, "swordbone");
  // 模拟 v1.3 的存档字段：没有 gifted，只有三战 progress 与 clears。
  s.version = 3;
  delete s.adventure.gifted;
  s.adventure.progress = { qinglan: 3, heishui: 2, jianzhong: 1, yunmeng: 0, guixu: 0, tianmen: 0 };
  s.adventure.clears = 1;
  s.adventure.wins = 5;
  s.adventure.attempts = 6;
  s.arts.learned = ["qi_blade"];
  s.arts.equipped = ["qi_blade"];
  s.treasures.owned = [];
  s.treasures.equipped = { weapon: null, armor: null, accessory: null };
  const beforeQi = s.qi;

  const migrated = Game.load(JSON.parse(JSON.stringify(s)), T0 + 100);
  assert.equal(migrated.version, engine.VERSION);
  assert.equal(engine.VERSION, 5);
  assert.deepEqual(migrated.adventure.gifted, { qinglan: true, heishui: false, jianzhong: false, yunmeng: false, guixu: false, tianmen: false });
  assert.equal(migrated.adventure.progress, undefined, "不再保留副本三战进度");
  assert.equal(migrated.adventure.clears, undefined);
  assert.equal(migrated.adventure.wins, 5, "猎杀胜场作为履历保留");
  assert.equal(migrated.adventure.attempts, 6);
  assert.equal(migrated.adventure.gifted.qinglan, true, "旧档已了结青岚山，不会重新发一份初猎馈赠");
  assert.ok(migrated.arts.learned.includes("spring_heal"), "已了结地图的术法会按旧进度补学");
  assert.equal(migrated.qi, beforeQi, "迁移本身不补发或扣除灵气");

  // 青岚山已领；黑水泽旧进度 2 未完成，现在仍可重新狩猎并领初猎馈赠。
  const again = withoutFortunes(() => Game.challengeAdventure(migrated, "qinglan", T0 + 110));
  assert.equal(again.firstHunt, false);
  assert.equal(again.gift, null);
  const heishui = withoutFortunes(() => Game.fightAdventureEncounter(migrated, "heishui", "毒沼蟾", T0 + 120));
  assert.equal(heishui.ok, true);
  assert.equal(heishui.win, true);
  assert.equal(heishui.firstHunt, true, "旧档未完成的地图在新版本首胜得初猎馈赠");
  assert.equal(migrated.adventure.gifted.heishui, true);
  assert.equal(migrated.adventure.progress, undefined);

  const roundTrip = Game.load(JSON.parse(JSON.stringify(migrated)), T0 + 200);
  assert.deepEqual(roundTrip.adventure.gifted, migrated.adventure.gifted);
  assert.equal(roundTrip.adventure.progress, undefined);
  assert.equal(roundTrip.adventure.clears, undefined);
});
