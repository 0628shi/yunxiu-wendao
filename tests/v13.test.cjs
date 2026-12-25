"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const engine = require(path.join(__dirname, "..", "app", "src", "main", "assets", "www", "engine.js"));
const {
  Game, ATTR_KEYS, FORMATION_MAX_LEVEL, FORMATION_TIERS, SECT_TASKS, SECT_RANKS,
  COMMON_TREASURE_IDS, TREASURE_BY_ID, TREASURE_BY_CONTRIBUTION, HUNT_LOOT, SEEK_STONES,
  TRAIN_COOLDOWN_SECONDS, SEEK_COOLDOWN_SECONDS, FORTUNE_CHANCE, FORTUNES
} = engine;

const T0 = 1_800_000_000_000;
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-8), `${a} ≈ ${b}`);

// 均衡加点的参考修士；Game.load 会补齐已满足条件的术法。抽掉先天词条对战斗的影响之外，
// 测试仍按原有平衡方式分配属性点。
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

// 某些任务/经济断言需要完全可预期的结果；临时把随机机缘概率设为 0，用完恢复。
function withoutFortunes(fn) {
  const saved = {};
  Object.keys(FORTUNE_CHANCE).forEach((key) => { saved[key] = FORTUNE_CHANCE[key]; FORTUNE_CHANCE[key] = 0; });
  try { return fn(); } finally { Object.keys(saved).forEach((key) => { FORTUNE_CHANCE[key] = saved[key]; }); }
}

test("聚灵阵：初始修炼速度加成 0，自己布置更省但有境界门槛，请阵师更贵且不看境界", () => {
  const s = Game.createState(T0);
  s.realm = 1;
  s.stones = 200;
  let info = Game.getFormationStatus(s);
  assert.equal(info.level, 0);
  assert.equal(info.bonus, 0);
  assert.equal(info.next.level, 1);
  assert.equal(info.next.ownCost, 80);
  assert.equal(info.next.hireCost, 140);
  assert.equal(Game.getCultivationSpeed(s), 1);
  close(Game.getFormationBonus(s), 0);

  let res = Game.buildFormation(s, "self", T0);
  assert.equal(res.ok, true);
  assert.equal(res.method, "self");
  assert.equal(res.cost, 80);
  assert.equal(s.stones, 120);
  assert.equal(s.formation.level, 1);
  close(Game.getFormationBonus(s), 0.2);
  assert.equal(res.speed, 1.2);
  assert.equal(s.journal[0].title, "布阵 · 一阶聚灵阵");
  assert.equal(s.journal[0].type, "formation");

  // 二阶：自己布置需要炼气三层（realm index 2），请阵师则不要求。
  info = Game.getFormationStatus(s);
  assert.equal(info.next.level, 2);
  assert.equal(info.next.ownCost, 220);
  assert.equal(info.next.hireCost, 360);
  assert.equal(info.next.selfRealm, 2);
  s.stones = 100;
  res = Game.buildFormation(s, "self", T0 + 1);
  assert.equal(res.reason, "realm");
  assert.equal(res.needRealm, 2);
  assert.equal(s.stones, 100, "失败不扣灵石");
  res = Game.buildFormation(s, "hire", T0 + 2);
  assert.equal(res.reason, "stones");
  assert.equal(res.cost, 360);
  assert.equal(s.stones, 100);
  s.stones = 400;
  res = Game.buildFormation(s, "hire", T0 + 3);
  assert.equal(res.ok, true);
  assert.equal(res.cost, 360, "请阵师代布为 1.6 倍价");
  assert.equal(s.stones, 40);
  assert.equal(s.formation.level, 2);
  close(Game.getFormationBonus(s), 0.4);
  assert.equal(Game.getCultivationSpeed(s), 1.4);
  assert.equal(s.journal[0].title, "布阵 · 二阶聚灵阵");

  s.realm = 4;
  s.stones = 560;
  res = Game.buildFormation(s, "self", T0 + 4);
  assert.equal(res.ok, true);
  assert.equal(s.stones, 0);
  assert.equal(s.formation.level, 3);
  close(Game.getFormationBonus(s), 0.6);
  assert.equal(Game.getCultivationSpeed(s), 1.6);
  assert.equal(s.journal[0].title, "布阵 · 三阶聚灵阵");
  assert.equal(Game.buildFormation(s, "other", T0 + 5).reason, "method");

  s.formation.level = FORMATION_MAX_LEVEL;
  info = Game.getFormationStatus(s);
  assert.equal(info.maxed, true);
  assert.equal(info.current.name, "九阶聚灵阵");
  assert.equal(Game.buildFormation(s, "self", T0 + 6).reason, "max");
  close(Game.getFormationBonus(s), 1.8);
  assert.equal(Game.getCultivationSpeed(s), 2.8);
  assert.equal(s.journal.filter((j) => j.type === "formation").length, 3);
  assert.equal(FORMATION_TIERS.length, 9);
  assert.ok(FORMATION_TIERS.every((tier) => tier.bonus === 0.2 && tier.hireCost > tier.ownCost));
});

test("静修：按当前修炼速度与地点加成立即得修为/灵气，调息 2 分钟后可再修", () => {
  const base = hero(2, "swordbone");
  withoutFortunes(() => {
    const effects = Game.getEffects(base);
    const qiBefore = base.qi;
    const res = Game.trainAtLocation(base, "qinglan", T0);
    assert.equal(res.ok, true);
    assert.equal(res.mode, "train");
    assert.equal(res.cultivation, Math.round(effects.cultivationPerSec * 90), "静修奖励 = 每息修为 × 90 息 × 地点加成");
    assert.equal(res.qi, Math.round(effects.qiPerSec * 60));
    assert.equal(base.adventure.trainings, 1);
    assert.equal(base.adventure.trainReadyAt, T0 + TRAIN_COOLDOWN_SECONDS * 1000);
    assert.equal(base.cultivation, res.cultivation);
    assert.ok(base.qi >= qiBefore + res.qi);
    assert.equal(res.fortune, null);
    assert.deepEqual(res.tasksReady, []);

    const before = base.cultivation;
    const cd = Game.trainAtLocation(base, "qinglan", T0 + 1000);
    assert.equal(cd.ok, false);
    assert.equal(cd.reason, "cooldown");
    assert.equal(cd.remainingMs, (TRAIN_COOLDOWN_SECONDS - 1) * 1000);
    assert.ok(base.cultivation >= before, "冷却中仍按行功自然增长，但不发静修奖励");
    const again = Game.trainAtLocation(base, "qinglan", T0 + (TRAIN_COOLDOWN_SECONDS + 5) * 1000);
    assert.equal(again.ok, true);
    assert.equal(base.adventure.trainings, 2);

    // 更快的修炼速度、更高的地点灵气浓度，都让静修所得更多。
    const fast = hero(2, "swordbone");
    fast.upgrades.breathing = 10;
    fast.upgrades.marrow = 10;
    fast.upgrades.turtle = 10;
    const fastRes = Game.trainAtLocation(fast, "qinglan", T0);
    assert.equal(fastRes.cultivation, Math.round(Game.getEffects(fast).cultivationPerSec * 90));
    assert.ok(fastRes.cultivation > res.cultivation * 2, "修炼速度 ×3.5 应明显高于基准");

    const deep = hero(4, "swordbone");
    deep.adventure.progress.qinglan = 3;
    const deepRes = Game.trainAtLocation(deep, "heishui", T0);
    assert.equal(deepRes.ok, true);
    assert.equal(deepRes.cultivation, Math.round(Game.getEffects(deep).cultivationPerSec * 90 * 1.12), "第二处地点静修加成 +12%");

    // 修为止于当前境界上限，不会因静修溢出。
    const capped = hero(1, "swordbone");
    capped.cultivation = 70;
    const cappedRes = Game.trainAtLocation(capped, "qinglan", T0);
    assert.equal(cappedRes.cultivation, 2);
    assert.equal(capped.cultivation, 72);

    const locked = Game.createState(T0);
    assert.equal(Game.trainAtLocation(locked, "qinglan", T0).reason, "realm");
    assert.equal(Game.trainAtLocation(locked, "nope", T0).reason, "unknown");
    assert.equal(locked.adventure.trainings, 0);
  });
});

test("寻宝：花一次气机得灵石与随机附赠，3 分钟后可再寻；关闭机缘时结果可预期", () => {
  withoutFortunes(() => {
    const s = hero(1, "swordbone");
    s.stones = 0;
    const first = Game.seekAtLocation(s, "qinglan", T0);
    assert.equal(first.ok, true);
    assert.equal(first.mode, "seek");
    assert.equal(first.fortune, null);
    assert.equal(s.stones, first.stones);
    assert.ok(first.stones >= Math.round(SEEK_STONES.qinglan * 0.65));
    assert.ok(first.stones <= Math.round(SEEK_STONES.qinglan * 1.55));
    assert.ok(first.qi >= 0 && first.herbs >= 0);
    assert.ok(first.newTreasures.every((item) => COMMON_TREASURE_IDS.includes(item.id)));
    assert.equal(s.adventure.seeks, 1);
    assert.equal(s.adventure.seekReadyAt, T0 + SEEK_COOLDOWN_SECONDS * 1000);
    const cooldown = Game.seekAtLocation(s, "qinglan", T0 + 1000);
    assert.equal(cooldown.ok, false);
    assert.equal(cooldown.reason, "cooldown");
    assert.equal(cooldown.remainingMs, (SEEK_COOLDOWN_SECONDS - 1) * 1000);
    const again = Game.seekAtLocation(s, "qinglan", T0 + (SEEK_COOLDOWN_SECONDS + 5) * 1000);
    assert.equal(again.ok, true);
    assert.equal(s.adventure.seeks, 2);
    assert.ok(s.stones > first.stones);

    // 多次寻宝（每次跳过冷却）应该能覆盖灵草/灵气附赠与凡品宝物随机掉落（概率性内容）。
    const many = hero(4, "swordbone");
    many.adventure.progress.qinglan = 3;
    let sawHerbs = false, sawQi = false, sawTreasure = false;
    for (let i = 0; i < 60; i++) {
      many.adventure.seekReadyAt = 0;
      const res = Game.seekAtLocation(many, "heishui", T0 + 500 + i * (SEEK_COOLDOWN_SECONDS + 1) * 1000);
      assert.equal(res.ok, true);
      if (res.herbs > 0) sawHerbs = true;
      if (res.qi > 0) sawQi = true;
      if (res.newTreasures.length > 0) sawTreasure = true;
    }
    assert.ok(sawHerbs, "多次寻宝应能寻得灵草");
    assert.ok(sawQi, "多次寻宝应能寻得灵气");
    assert.ok(sawTreasure, "多次寻宝应能寻得凡品宝物");
    assert.deepEqual(many.treasures.owned.slice().sort(), COMMON_TREASURE_IDS.slice().sort());

    const locked = hero(1, "swordbone");
    assert.equal(Game.seekAtLocation(locked, "heishui", T0).reason, "realm");
  });
});

test("机缘：六类机缘各有明确奖励、纪事与累计次数；触发概率为 0 时不会出现", () => {
  const chanceZero = withoutFortunes(() => Game.rollFortune(hero(1, "swordbone"), "qinglan", "seek", 123456, T0));
  assert.equal(chanceZero, null);

  const spring = hero(1, "swordbone");
  let res = Game.applyFortune(spring, "qinglan", "spirit_spring", T0 + 1);
  assert.equal(res.ok, true);
  assert.ok(res.reward.cultivation > 0 && res.reward.qi > 0);
  assert.equal(spring.adventure.fortunes, 1);
  assert.equal(spring.journal[0].title, "机缘 · 灵泉洗髓");
  assert.equal(spring.journal[0].type, "fortune");
  assert.equal(spring.journal[0].kicker, "山外机缘");

  const cache = hero(1, "swordbone");
  res = Game.applyFortune(cache, "qinglan", "ancient_cache", T0);
  assert.equal(res.reward.stones, Math.round(15 * 2.5));
  assert.equal(cache.stones, res.reward.stones);

  const core = hero(1, "swordbone");
  const qiPerSec = Game.getEffects(core).qiPerSec;
  res = Game.applyFortune(core, "qinglan", "beast_core", T0);
  assert.equal(res.reward.qi, Math.round(qiPerSec * 240));
  assert.equal(res.reward.herbs, 1);
  assert.equal(core.herbs, 1);

  const manual = hero(1, "swordbone");
  res = Game.applyFortune(manual, "qinglan", "lost_manual", T0);
  assert.equal(res.newTreasures.length, 1);
  assert.ok(COMMON_TREASURE_IDS.includes(res.newTreasures[0].id));
  assert.ok(manual.treasures.owned.includes(res.newTreasures[0].id));
  manual.treasures.owned = COMMON_TREASURE_IDS.slice();
  res = Game.applyFortune(manual, "qinglan", "lost_manual", T0 + 1);
  assert.equal(res.newTreasures.length, 0, "凡品宝物已齐时不再重复掉落");
  assert.ok(res.reward.stones > 0, "重复的遗匣改发灵石");

  const sage = hero(1, "swordbone");
  const freeBefore = sage.attrs.free;
  const earnedBefore = sage.attrEarned;
  res = Game.applyFortune(sage, "qinglan", "sage_point", T0);
  assert.equal(res.reward.attrPoints, 1);
  assert.equal(sage.attrs.free, freeBefore + 1);
  assert.equal(sage.attrEarned, earnedBefore + 1);

  const letter = hero(1, "swordbone");
  res = Game.applyFortune(letter, "qinglan", "sect_letter", T0);
  assert.equal(res.reward.contribution, 8);
  assert.equal(letter.sect.contribution, 8);
  assert.equal(letter.sect.earnedContribution, 8);

  // 把触发概率临时拉满，rollFortune 一定会调用 applyFortune 并写入纪事。
  const savedSeekChance = FORTUNE_CHANCE.seek;
  try {
    FORTUNE_CHANCE.seek = 1;
    const forced = Game.rollFortune(letter, "qinglan", "seek", 42, T0 + 2);
    assert.ok(forced && forced.ok);
    assert.equal(forced.chance, 1);
    assert.equal(letter.adventure.fortunes, 2);
    assert.equal(letter.journal[0].type, "fortune");
  } finally {
    FORTUNE_CHANCE.seek = savedSeekChance;
  }
  assert.equal(FORTUNES.length, 6);
  assert.equal(new Set(FORTUNES.map((f) => f.kind)).size, 6, "六类机缘各有不同的奖励类型");
  assert.equal(Game.applyFortune(spring, "qinglan", "nope", T0).reason, "unknown");
  assert.equal(Game.applyFortune(spring, "nope", "spirit_spring", T0).reason, "unknown");
});

test("宗门任务：接取后才计进度，五类行为分别推进；交差得贡献并可晋升品阶", () => {
  withoutFortunes(() => {
    const s = hero(2, "swordbone");
    s.qi = 500000;
    for (const task of SECT_TASKS) assert.equal(Game.acceptTask(s, task.id).ok, true);
    assert.equal(Game.acceptTask(s, "patrol").reason, "active");
    assert.equal(Game.acceptTask(s, "nope").reason, "unknown");
    assert.equal(Game.getSectRank(s).name, "记名弟子");
    assert.equal(Game.claimTask(s, "patrol", T0).reason, "incomplete");

    let r = Game.buyUpgrade(s, "breathing", T0 + 1);
    assert.equal(r.ok, true);
    assert.ok(r.tasksReady.some((task) => task.id === "study"));
    assert.equal(s.sect.tasks.study.progress, 1);
    r = Game.trainAtLocation(s, "qinglan", T0 + 2);
    assert.equal(r.ok, true);
    assert.ok(r.tasksReady.some((task) => task.id === "meditate"));
    assert.equal(s.sect.tasks.meditate.progress, 1);
    r = Game.seekAtLocation(s, "qinglan", T0 + 3);
    assert.equal(r.ok, true);
    assert.ok(r.tasksReady.some((task) => task.id === "forage"));
    assert.equal(s.sect.tasks.forage.progress, 1);
    for (let i = 0; i < 2; i++) {
      r = Game.challengeAdventure(s, "qinglan", T0 + 10 + i);
      assert.equal(r.ok, true);
      assert.equal(r.win, true);
    }
    assert.equal(s.sect.tasks.patrol.progress, 2, "两次猎杀胜利推进巡山任务");
    r = Game.challengeSect(s, "waimen", T0 + 20);
    assert.equal(r.ok, true);
    assert.equal(r.win, true);
    assert.ok(r.tasksReady.some((task) => task.id === "spar"));
    assert.equal(r.contributionEarned, 4, "大比每胜一场得 4 点贡献");
    assert.equal(s.sect.tasks.spar.progress, 1);

    let sumContribution = 0;
    let sumStones = 0;
    for (const task of SECT_TASKS) {
      const claimed = Game.claimTask(s, task.id, T0 + 30);
      assert.equal(claimed.ok, true, task.id + " 应可交差");
      assert.equal(claimed.contribution, task.reward.contribution);
      assert.equal(claimed.stones, task.reward.stones || 0);
      sumContribution += claimed.contribution;
      sumStones += claimed.stones;
      assert.equal(s.sect.tasks[task.id].active, false);
      assert.equal(s.sect.tasks[task.id].progress, 0);
      assert.ok(claimed.rank && claimed.rank.name);
    }
    assert.equal(s.sect.tasksCompleted, 5);
    assert.equal(sumContribution, 68);
    assert.equal(sumStones, 14);
    assert.equal(s.sect.contribution, 68 + 4);
    assert.equal(s.sect.earnedContribution, 68 + 4);
    assert.equal(Game.getSectRank(s).name, "外门弟子");
    assert.equal(s.sect.tasks.study.progress, 0);
    assert.equal(Game.claimTask(s, "study", T0 + 31).reason, "inactive");
    assert.equal(s.journal[0].title, "交差 · 参悟功法");
    assert.equal(s.journal[0].type, "task");
    assert.equal(Game.acceptTask(s, "study").ok, true);
    assert.equal(Game.claimTask(s, "study", T0 + 32).reason, "incomplete");

    // 再胜两场外门小比：夺魁，贡献 +4 + 4 + 20，累计达到 100 并有一冠 -> 内门弟子。
    const a = Game.challengeSect(s, "waimen", T0 + 100);
    const b = Game.challengeSect(s, "waimen", T0 + 110);
    assert.equal(a.win && b.win, true);
    assert.equal(b.tierComplete, true);
    assert.equal(b.contributionEarned, 4);
    assert.equal(b.titleContribution, 20);
    assert.equal(s.sect.earnedContribution, 100);
    const rank = Game.getSectRank(s);
    assert.equal(rank.name, "内门弟子");
    assert.equal(rank.index, 2);
    assert.equal(rank.next.name, "真传弟子");
    assert.equal(rank.needContribution, 100);
    assert.equal(rank.needTitles, 1);
    const rankReady = Game.claimTask(s, "study", T0 + 33);
    assert.equal(rankReady.ok, false, "尚未完成的重新接取任务不能交差");
  });
});

test("弟子品阶：按累计贡献与大比夺魁数双条件划分，共五阶", () => {
  assert.deepEqual(SECT_RANKS.map((r) => r.name), ["记名弟子", "外门弟子", "内门弟子", "真传弟子", "亲传弟子"]);
  const rankAt = (earned, titles) => {
    const s = Game.createState(T0);
    s.sect.earnedContribution = earned;
    s.sect.clears = titles;
    return Game.getSectRank(s);
  };
  assert.equal(rankAt(0, 0).name, "记名弟子");
  assert.equal(rankAt(19, 0).name, "记名弟子");
  assert.equal(rankAt(20, 0).name, "外门弟子");
  assert.equal(rankAt(79, 4).name, "外门弟子");
  assert.equal(rankAt(80, 0).name, "外门弟子", "还缺一次大比夺魁");
  assert.equal(rankAt(80, 1).name, "内门弟子");
  assert.equal(rankAt(199, 2).name, "内门弟子");
  assert.equal(rankAt(200, 1).name, "内门弟子", "真传弟子需两次夺魁");
  assert.equal(rankAt(200, 2).name, "真传弟子");
  assert.equal(rankAt(499, 5).name, "真传弟子");
  assert.equal(rankAt(500, 2).name, "真传弟子");
  assert.equal(rankAt(500, 3).name, "亲传弟子");
  const top = rankAt(9999, 5);
  assert.equal(top.next, null);
  assert.equal(top.needContribution, 0);
  assert.equal(top.needTitles, 0);
  const inner = rankAt(100, 1);
  assert.equal(inner.next.name, "真传弟子");
  assert.equal(inner.needContribution, 100);
  assert.equal(inner.needTitles, 1);
});

test("贡献阁：以贡献点兑换独有宝物并自动佩戴，扣款/已拥有/不足/未知均正确处理", () => {
  const s = hero(2, "swordbone");
  s.sect.contribution = 100;
  s.sect.earnedContribution = 300;
  assert.equal(Game.exchangeTreasure(s, "nope", T0).reason, "unknown");
  let res = Game.exchangeTreasure(s, "legacy_sword", T0);
  assert.equal(res.ok, true);
  assert.equal(res.cost, TREASURE_BY_CONTRIBUTION.legacy_sword);
  assert.equal(res.contribution, 10);
  assert.equal(s.sect.contribution, 10);
  assert.equal(s.sect.earnedContribution, 300, "消费不减少累计贡献（只影响可用贡献）");
  assert.ok(s.treasures.owned.includes("legacy_sword"));
  assert.equal(s.treasures.equipped.weapon, "legacy_sword", "空余法器栏自动佩戴");
  assert.equal(s.journal[0].title, "兑换 · 传功木剑");
  assert.equal(s.journal[0].type, "exchange");
  assert.equal(Game.exchangeTreasure(s, "legacy_sword", T0).reason, "owned");
  res = Game.exchangeTreasure(s, "sect_crest", T0);
  assert.equal(res.reason, "contribution");
  assert.equal(res.cost, TREASURE_BY_CONTRIBUTION.sect_crest);
  assert.equal(s.treasures.owned.includes("sect_crest"), false);
  s.sect.contribution = 70;
  res = Game.exchangeTreasure(s, "sect_crest", T0 + 1);
  assert.equal(res.ok, true);
  assert.equal(res.contribution, 10);
  assert.equal(s.sect.earnedContribution, 300);
  assert.equal(s.treasures.equipped.accessory, "sect_crest");
  assert.equal(s.journal[0].title, "兑换 · 青岚宗徽");
  assert.equal(s.journal[0].kicker, "宗门贡献阁");
  const exclusive = Object.keys(TREASURE_BY_CONTRIBUTION);
  assert.equal(exclusive.length, 5);
  assert.ok(exclusive.every((id) => TREASURE_BY_ID[id] && !TREASURE_BY_ID[id].common));
  // 贡献阁宝物不会在寻常战利中凭空出现，且贡献不足/已拥有时不会扣点。
  const poor = hero(1, "swordbone");
  poor.sect.contribution = 5;
  const before = poor.sect.contribution;
  assert.equal(Game.exchangeTreasure(poor, "sect_crest", T0).reason, "contribution");
  assert.equal(poor.sect.contribution, before);
  assert.equal(poor.treasures.owned.length, 0);
});

test("山外战利与宗门奖励：猎杀/寻宝/静修与宗门大比的经济面板数值齐全", () => {
  const s = hero(2, "swordbone");
  s.sect.earnedContribution = 10;
  const stats = Game.getStats(s);
  for (const key of ["stones", "formationLevel", "formationBonus", "cultivationSpeed", "contribution", "earnedContribution", "sectRank", "sectRankShort", "tasksCompleted", "trainings", "seeks", "fortunes"]) {
    assert.ok(Object.prototype.hasOwnProperty.call(stats, key), "getStats 应包含 " + key);
  }
  assert.equal(stats.formationLevel, 0);
  assert.equal(stats.cultivationSpeed, 1);
  assert.equal(stats.sectRank, "记名弟子");
  assert.equal(stats.stones, 0);
  assert.equal(stats.contribution, 0);
  assert.ok(HUNT_LOOT.qinglan.stones > 0 && SEEK_STONES.qinglan > 0);
  assert.equal(engine.TRAIN_COOLDOWN_SECONDS, 120);
  assert.equal(engine.SEEK_COOLDOWN_SECONDS, 180);
  assert.equal(engine.CULTIVATION_SPEED_BASE, 1);
});
