// 数值节奏模拟：node tools/simulate.cjs [每秒吐纳次数] [模拟天数]
// 仅作平衡参考，不是游戏运行依赖。
const engine = require("../app/src/main/assets/www/engine.js");
const { Game, REALMS, UPGRADE_KEYS, UPGRADES } = engine;

const tapsPerSecond = Number(process.argv[2] || 1.5);
const days = Number(process.argv[3] || 14);
const state = Game.createState(0);
let now = 0;
let lastRealm = 0;
const started = Date.now();

function seconds(n) {
  if (n < 60) return n.toFixed(0) + "s";
  if (n < 3600) return (n / 60).toFixed(1) + "m";
  if (n < 86400) return (n / 3600).toFixed(2) + "h";
  return (n / 86400).toFixed(2) + "d";
}

function acquire() {
  // 先顾破境丹，再考虑功法、灵田与丹药。
  const bp = Game.getBreakPill(state);
  if (bp) {
    const needPill = state.cultivation >= Game.getRequirement(state) * 0.65;
    if (needPill) {
      const craft = Game.craftBreakPill(state, bp.key, now);
      if (craft.ok && state.cultivation >= Game.getRequirement(state)) return;
      if (!craft.ok && craft.reason === "have") return;
      if (!craft.ok) return;
    }
  }
  const garden = Game.getGardenStats(state);
  let safety = 0;
  while (safety++ < 20) {
    let bought = false;
    for (const key of UPGRADE_KEYS) {
      const r = Game.buyUpgrade(state, key, now);
      if (r.ok) { bought = true; break; }
    }
    if (bought) continue;
    if (state.realm >= 1 && Game.buyGardenUpgrade(state, now).ok) continue;
    for (const id of ["qi", "insight"]) {
      if (Game.craftPill(state, id, now).ok) { bought = true; break; }
    }
    if (!bought) break;
  }
}

const perSecondTaps = tapsPerSecond;
let tapAccumulator = 0;
const totalSteps = Math.round(days * 86400);
for (let s = 1; s <= totalSteps; s++) {
  now = s * 1000;
  tapAccumulator += perSecondTaps;
  while (tapAccumulator >= 1) {
    Game.tap(state, now);
    tapAccumulator -= 1;
  }
  Game.tendGarden(state, now);
  if (s % 3 === 0) {
    acquire();
    const b = Game.breakthrough(state, now);
    if (b.ok) {
      console.log(
        `${seconds(s).padStart(7)}  ${REALMS[lastRealm].name} → ${b.realm.name}` +
        `  (吐纳 ${state.taps}, 灵气 ${state.qi.toFixed(0)}, 灵草 ${state.herbs})`
      );
      lastRealm = state.realm;
      acquire();
    }
  }
  // 实际游戏中洞府外事会停功，需回修行页手动续修；本工具只做修炼节奏参考，假设修士每次都会立刻续修。
  if (state.cultivating === false) Game.resumeCultivation(state, now);
  if (state.realm === REALMS.length - 1) break;
}
const elapsed = (Date.now() - started) / 1000;
console.log(`\n模拟 ${days} 天，每秒 ${tapsPerSecond} 次吐纳；停在 ${REALMS[state.realm].name}，已用 ${seconds(now / 1000)}。`);
const e = Game.getEffects(state);
console.log("灵气/息", e.qiPerSec.toFixed(3), "修为/息", e.cultivationPerSec.toFixed(3),
  "吐纳", e.tapQi.toFixed(3), e.tapCultivation.toFixed(3));
console.log("等级", JSON.stringify(state.upgrades), "灵田", state.garden.level, "聚气丹", state.pills.qi,
  "洗髓丹", state.pills.insight, "灵草", state.herbs, "实战耗时", elapsed.toFixed(1) + "s");
