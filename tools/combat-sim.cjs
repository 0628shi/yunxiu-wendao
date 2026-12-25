// 战斗数值参考：node tools/combat-sim.cjs [traitId|none] [samples]
// 「均衡加点」按 体魄 → 灵性 → 神识 → 身法 的顺序轮流分配全部属性点。
const engine = require("../app/src/main/assets/www/engine.js");
const { Game, MAPS, SECT_TIERS, REALMS } = engine;
const { attrPointsByRealm, resolveBattle, getCombatStats } = Game;

const traitId = process.argv[2] && process.argv[2] !== "none" ? process.argv[2] : null;
const samples = Number(process.argv[3] || 200);
const T0 = 1_800_000_000_000;
const keys = ["physique", "spirit", "sense", "agility"];

function balanced(realm, trait) {
  const state = Game.createState(T0);
  state.realm = realm;
  state.traits.chosen = !!trait;
  state.traits.id = trait || null;
  const total = attrPointsByRealm(realm);
  state.attrEarned = total;
  state.attrs = { free: total, physique: 0, spirit: 0, sense: 0, agility: 0 };
  for (let i = 0; i < total; i++) state.attrs[keys[i % keys.length]] += 1;
  return state;
}

function winRate(realm, opponent, label, trait) {
  const state = balanced(realm, trait);
  const player = getCombatStats(state);
  let wins = 0;
  for (let s = 0; s < samples; s++) {
    if (resolveBattle(player, opponent, 1013904223 + s * 2654435761).win) wins++;
  }
  const pct = ((wins / samples) * 100).toFixed(0) + "%";
  console.log(`${label.padEnd(8)} ${opponent.name.padEnd(9)} 对手 HP ${String(opponent.hp).padStart(4)} / 攻 ${String(opponent.attack).padStart(3)} / 防 ${String(opponent.defense).padStart(2)}  我方 HP ${player.maxHp} 攻 ${player.attack} 防 ${player.defense}  胜率 ${pct}`);
  return wins / samples;
}

console.log(`词条：${traitId || "无（均衡加点）"}；每个对手模拟 ${samples} 次\n`);
console.log("== 山外地图（按地图等级与解锁境界）==");
for (const map of MAPS) {
  console.log(`\n${map.name} Lv.${map.level}（${REALMS[map.unlockStage].name}开启；妖兽 Lv.${map.monsterLevelRange[0]}–${map.monsterLevelRange[1]}）`);
  for (const enc of map.monsters) winRate(map.unlockStage, enc, map.id, traitId);
}
console.log("\n== 宗门大比（按解锁境界）==");
for (const tier of SECT_TIERS) {
  console.log(`\n${tier.name}（${REALMS[tier.unlockStage].name}开启）`);
  for (const opp of tier.opponents) winRate(tier.unlockStage, opp, tier.id, traitId);
}
