"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const { Game, FORGE_RECIPES, TREASURE_BY_ID, TREASURES, REALMS } = engine;

const T0 = 1_800_000_000_000;
const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected}`);
function fresh(extra) {
  const s = Game.createState(T0);
  if (extra) Object.assign(s, extra);
  return s;
}

test("停功：外事成功才停，停功时不聚气不悟道，吐纳与续修从此刻恢复", () => {
  const s = fresh({ realm: 2, traits: { chosen: true, id: "swordbone", offered: [] } });
  assert.equal(s.cultivating, true);
  assert.equal(s.version, 6);
  const nominalQi = Game.getEffects(s).qiPerSec;
  Game.sync(s, T0 + 10_000); // 停功前先结算这段打坐
  const qiBefore = s.qi;
  const cultBefore = s.cultivation;
  assert.ok(qiBefore > 0 && cultBefore > 0);

  // 外事成功 → 停功
  const travel = Game.startTravel(s, "shandong", T0 + 10_000);
  assert.equal(travel.ok, true);
  assert.equal(s.cultivating, false);
  const effects = Game.getEffects(s);
  assert.equal(effects.passiveQiPerSec, 0, "停功后被动灵气为 0");
  assert.equal(effects.passiveCultivationPerSec, 0, "停功后被动修为为 0");
  assert.equal(effects.qiPerSec, nominalQi, "静修/云游奖励仍按名义每息产出计算");
  assert.equal(effects.cultivating, false);

  // 停在原处 100 秒：不涨灵气/修为，也不弹闭关归来
  const paused = Game.sync(s, T0 + 110_000);
  assert.equal(paused.qi, 0);
  assert.equal(paused.cultivation, 0);
  assert.equal(paused.offline, null);
  assert.equal(s.qi, qiBefore);
  assert.equal(s.cultivation, cultBefore);

  // 回修行页手动继续：停功的空白不补算，只从续修后计时
  const resumed = Game.resumeCultivation(s, T0 + 110_000);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.resumed, true);
  assert.equal(s.cultivating, true);
  const after = Game.sync(s, T0 + 111_000);
  close(after.qi, effects.passiveQiPerSec || Game.getEffects(s).qiPerSec, 1e-9);
  close(s.qi, qiBefore + Game.getEffects(s).qiPerSec, 1e-6);
  assert.ok(s.cultivation > cultBefore);
  assert.ok(s.cultivation < cultBefore + Game.getEffects(s).cultivationPerSec * 2, "不会补算停功期间 100 秒");

  // 停功后轻触吐纳也会重续修炼，并获得一次吐纳收益
  const s2 = fresh({ realm: 2, traits: { chosen: true, id: "swordbone", offered: [] } });
  Game.startTravel(s2, "shandong", T0);
  assert.equal(s2.cultivating, false);
  const tap = Game.tap(s2, T0 + 10_000);
  assert.equal(tap.ok, true);
  assert.equal(tap.resumed, true);
  assert.equal(s2.cultivating, true);
  assert.equal(s2.taps, 1);
});

test("停功：失败尝试不停功；买功法与破境不停功；炼丹、种植、布阵与炼器成功会停功", () => {
  const failed = fresh({ realm: 0 });
  assert.equal(Game.startTravel(failed, "shandong", T0).ok, false, "境界不足的云游尝试失败");
  assert.equal(failed.cultivating, true, "失败的尝试不应停功");
  const poor = fresh({ realm: 2 });
  assert.equal(Game.forgeArtifact(poor, "peachwood_sword", T0).reason, "stones");
  assert.equal(poor.cultivating, true, "材料不足的炼器不打断打坐");

  const up = fresh({ realm: 0, qi: 1000 });
  assert.equal(Game.buyUpgrade(up, "breathing", T0).ok, true);
  assert.equal(up.cultivating, true, "参悟功法属于修炼的一部分，不停功");

  const garden = fresh({ realm: 2, herbs: 1000 });
  assert.equal(Game.buyGardenUpgrade(garden, T0).ok, true);
  assert.equal(garden.cultivating, false, "照料灵田/春雨诀是外事，成功后停功");
  assert.equal(garden.cultivating, false);

  const formation = fresh({ realm: 2, stones: 1000 });
  assert.equal(Game.buildFormation(formation, "self", T0).ok, true);
  assert.equal(formation.cultivating, false, "布阵成功停功");

  const pill = fresh({ realm: 2, herbs: 100, qi: 1000 });
  assert.equal(Game.craftPill(pill, "qi", T0).ok, true);
  assert.equal(pill.cultivating, false, "炼丹成功停功");

  const planted = fresh({ realm: 2 });
  assert.equal(Game.tendGarden(planted, T0).ok, true);
  assert.equal(planted.cultivating, false, "播种灵田成功停功");

  const forge = fresh({ realm: 2, stones: 160, herbs: 6 });
  assert.equal(Game.forgeArtifact(forge, "peachwood_sword", T0).ok, true);
  assert.equal(forge.cultivating, false, "炼器成功停功");

  const hunter = fresh({
    realm: 1,
    attrs: { free: 0, physique: 2, spirit: 3, sense: 1, agility: 1 },
    attrEarned: 7,
    traits: { chosen: true, id: "swordbone", offered: [] }
  });
  const explore = Game.exploreAdventure(hunter, "qinglan", T0);
  assert.equal(explore.ok, true, "青岚山可入山随机遇怪");
  assert.equal(hunter.cultivating, false, "入山寻妖属于外事，遇怪后停功");
});

test("旧档迁移：v5 无 cultivating 字段默认仍在打坐，显式停功可保留", () => {
  const old = Game.createState(T0);
  delete old.cultivating;
  old.version = 5;
  const loadedOld = Game.load(JSON.parse(JSON.stringify(old)), T0 + 1000);
  assert.equal(loadedOld.version, 6);
  assert.equal(loadedOld.cultivating, true);
  const paused = JSON.parse(JSON.stringify(old));
  paused.cultivating = false;
  const loadedPaused = Game.load(paused, T0 + 1000);
  assert.equal(loadedPaused.cultivating, false);
});

test("炼器：四件法器/宝物各有配方；境界、材料、重复打造与自动佩戴都被校验", () => {
  assert.equal(FORGE_RECIPES.length, 4);
  assert.equal(TREASURES.length, 22);
  for (const recipe of FORGE_RECIPES) {
    const item = TREASURE_BY_ID[recipe.treasureId];
    assert.ok(item, "配方对应的宝物存在");
    assert.equal(item.id, recipe.id);
    assert.ok(REALMS[recipe.unlockStage], "配方解锁境界存在");
    assert.equal(recipe.id, Game.getForgeInfo(fresh(), recipe.id).id);
    assert.equal(item.common, undefined, "炼器宝物不随机掉落");
  }

  const locked = fresh({ realm: 0, stones: 99999, herbs: 99999 });
  const lockedRes = Game.forgeArtifact(locked, "peachwood_sword", T0);
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedRes.reason, "locked");
  assert.equal(locked.treasures.owned.length, 0);
  assert.equal(locked.stones, 99999);
  assert.equal(locked.herbs, 99999);
  assert.equal(locked.cultivating, true, "失败不停功");

  const s = fresh({ realm: 2, stones: 160, herbs: 6, traits: { chosen: true, id: "swordbone", offered: [] } });
  const info = Game.getForgeInfo(s, "peachwood_sword");
  assert.equal(info.unlocked, true);
  assert.equal(info.canForge, true);
  const res = Game.forgeArtifact(s, "peachwood_sword", T0);
  assert.equal(res.ok, true);
  assert.equal(res.name, "青岚桃木剑");
  assert.equal(res.stones, 0);
  assert.equal(res.herbs, 0);
  assert.equal(s.stones, 0);
  assert.equal(s.herbs, 0);
  assert.ok(s.treasures.owned.includes("peachwood_sword"));
  assert.equal(s.treasures.equipped.weapon, "peachwood_sword", "空佩位自动佩戴");
  assert.equal(res.granted.newly, true);
  assert.equal(res.granted.equipped, true);
  assert.equal(res.journal, undefined);
  assert.equal(s.journal[0].type, "forge");
  assert.match(s.journal[0].title, /炼器 · 青岚桃木剑/);
  assert.equal(s.cultivating, false, "炼器成功停功");

  const again = Game.forgeArtifact(s, "peachwood_sword", T0);
  assert.equal(again.ok, false);
  assert.equal(again.reason, "owned");
  assert.equal(s.treasures.owned.length, 1);
  assert.equal(s.stones, 0, "重复打造不扣材料");
  assert.equal(Game.getForgeInfo(s, "peachwood_sword").canForge, false);

  const noHerbs = fresh({ realm: 2, stones: 160, herbs: 5 });
  const herbsRes = Game.forgeArtifact(noHerbs, "peachwood_sword", T0);
  assert.equal(herbsRes.ok, false);
  assert.equal(herbsRes.reason, "herbs");
  assert.equal(noHerbs.stones, 160, "失败不扣灵石");
  assert.equal(noHerbs.herbs, 5, "失败不扣灵草");
  assert.equal(noHerbs.cultivating, true, "材料失败不停功");

  const high = fresh({ realm: 12, stones: 5000, herbs: 100 });
  assert.equal(Game.forgeArtifact(high, "starlight_orb", T0).ok, true);
  assert.ok(high.treasures.owned.includes("starlight_orb"));
  assert.equal(high.treasures.equipped.accessory, "starlight_orb");
  assert.ok(Game.getTreasureBonuses(high).spellPct >= 0.10, "炼器宝物计入战斗/修炼加成");

  const roundtrip = Game.load(JSON.parse(JSON.stringify(s)), T0 + 5000);
  assert.ok(roundtrip.treasures.owned.includes("peachwood_sword"));
  assert.equal(roundtrip.treasures.equipped.weapon, "peachwood_sword");
  assert.equal(roundtrip.cultivating, false, "停功状态可持久化");
});
