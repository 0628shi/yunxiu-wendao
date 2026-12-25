/*
 * 真机 / 模拟器 Android WebView 的 CDP 冒烟脚本（debug 构建）。
 * 用法：
 *   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *   node tools/android-e2e.cjs first    # 全新安装后：择词条、破境自悟术法、静修/寻宝、青岚山随机遇怪/逃跑、初猎馈赠与三次猎杀、自己布置一阶聚灵阵
 *   # 强制停止并重新打开应用（重新转发端口）
 *   node tools/android-e2e.cjs persist  # 验证强停重开恢复炼气二层、词条、属性点、术法、宝物、青岚山初猎馈赠、历练次数、一阶聚灵阵与逃跑记录
 *   node tools/android-e2e.cjs sect     # 接续存档：突破炼气三层、加点夺外门魁首、获得贡献并接取宗门任务
 * 可选环境变量：ANDROID_CDP_PORT（默认 9222）、ANDROID_SHOT_PATH（截图输出路径）
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const port = process.env.ANDROID_CDP_PORT || "9222";
const phase = process.argv[2] || "first";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SAVE_KEY = "yunxiu-wendao-save-v1";

async function connect() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((t) => t.type === "page" && t.url.includes("android_asset"));
  if (!target) throw new Error("找不到本地游戏页的 WebView DevTools target");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const events = { exceptions: [], logs: [] };
  let nextId = 1;
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      events.exceptions.push(JSON.stringify(msg.params.exceptionDetails));
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      events.logs.push(msg.params.entry.text);
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  await send("Runtime.enable");
  await send("Log.enable");
  return { send, evaluate, events, close: () => ws.close() };
}

async function waitFor(cdp, expression, timeoutMs) {
  const end = Date.now() + (timeoutMs || 8000);
  while (Date.now() < end) {
    if (await cdp.evaluate(expression)) return;
    await sleep(150);
  }
  throw new Error("等待条件超时：" + expression);
}

async function click(cdp, selector) {
  const info = await cdp.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, disabled: !!el.disabled, text: el.textContent.trim() };
  })()`);
  if (!info) throw new Error("找不到元素：" + selector);
  if (info.disabled) throw new Error("元素被禁用：" + selector + " → " + info.text);
  if (info.w < 1 || info.h < 1) throw new Error("元素不可见：" + selector);
  await sleep(80);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: info.x, y: info.y });
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: info.x, y: info.y, button: "left", buttons: 1, clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: info.x, y: info.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(130);
  return info;
}

async function getState(cdp) {
  return cdp.evaluate(`(() => {
    window.YunxiuApp.saveNow();
    return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)}));
  })()`);
}

function assert(condition, message) {
  if (!condition) throw new Error("断言失败：" + message);
}

async function readText(cdp, selector) {
  return cdp.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent.trim() : null; })()`);
}

async function waitNoModal(cdp) {
  await waitFor(cdp, "!document.querySelector('#modalRoot').children.length", 8000);
  await sleep(220);
}

async function clickNav(cdp, tab) {
  await click(cdp, `.nav-btn[data-tab="${tab}"]`);
  await waitFor(cdp, `!document.querySelector('.page[data-page="${tab}"]').hidden`, 5000);
  await sleep(420);
}

async function chooseOrigin(cdp) {
  await waitFor(cdp, "!!document.querySelector('.origin-modal')", 8000);
  await sleep(260);
  const cards = await cdp.evaluate("document.querySelectorAll('.trait-card').length");
  assert(cards === 3, "开局应展示三选一词条，实际 " + cards);
  assert(await cdp.evaluate("document.querySelector('[data-action=\"confirm-origin\"]').disabled") === true, "未选词条前确认按钮应禁用");
  await click(cdp, ".trait-card");
  await sleep(200);
  await click(cdp, '[data-action="origin-attr"][data-attr="physique"][data-delta="1"]');
  await sleep(120);
  await click(cdp, '[data-action="origin-attr"][data-attr="spirit"][data-delta="1"]');
  await sleep(150);
  await click(cdp, '[data-action="confirm-origin"]');
  await waitNoModal(cdp);
  const state = await getState(cdp);
  assert(state.traits.chosen === true, "应完成择词条");
  assert(state.attrs.free === 3 && state.attrs.physique === 1 && state.attrs.spirit === 1,
    "初始属性点分配不符：" + JSON.stringify(state.attrs));
  return state;
}

async function breakthrough(cdp, expectedTitle) {
  await click(cdp, "#breakBtn");
  await waitFor(cdp, "!!document.querySelector('.breakthrough-modal')", 8000);
  await sleep(260);
  const title = await readText(cdp, ".ceremony-title");
  const reward = await readText(cdp, ".ceremony-reward");
  const art = await readText(cdp, ".ceremony-art");
  assert(title === expectedTitle, "破境标题应为 " + expectedTitle + "，实际 " + title);
  assert(reward && reward.indexOf("属性点") >= 0, "破境典仪应显示属性点奖励");
  await click(cdp, ".breakthrough-modal .primary-btn");
  await waitNoModal(cdp);
  return { title, reward, art };
}

async function allocate(cdp, attr, count, scope) {
  const root = scope || "#adventureContent";
  for (let i = 0; i < count; i++) {
    await click(cdp, `${root} [data-action="allocate-attr"][data-attr="${attr}"]`);
    await sleep(140);
  }
}

async function fightAdventure(cdp) {
  const monsters = ["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"];
  for (let i = 0; i < 3; i++) {
    await click(cdp, "[data-chapter-card='qinglan'] [data-action=\"explore-adventure\"]");
    await waitFor(cdp, "!!document.querySelector('.battle-modal')", 8000);
    await sleep(260);
    const name = await readText(cdp, "#battleIntroTitle");
    assert(monsters.indexOf(name) >= 0, "青岚山随机遇怪应来自本图四种妖兽，实际 " + name);
    const kicker = await readText(cdp, ".battle-modal .modal-kicker");
    assert(kicker.indexOf("地图 Lv.1 · 妖兽 Lv.") >= 0, "遇怪标题应标明地图/妖兽等级：" + kicker);
    assert(await cdp.evaluate("!!document.querySelector('[data-action=\"fight-adventure\"]') && !!document.querySelector('[data-action=\"flee-adventure\"]')"),
      "遇怪弹层应同时提供「攻击」与「逃跑」");
    await click(cdp, '[data-action="fight-adventure"]');
    await waitFor(cdp, "!!document.querySelector('.battle-result-modal')", 8000);
    await sleep(320);
    const title = await readText(cdp, "#battleResultTitle");
    assert(title === (i === 0 ? "初猎 · 青岚山" : "胜 · " + name), "第 " + (i + 1) + " 次猎杀结果标题不符：" + title);
    const rewards = await readText(cdp, ".battle-result-modal .battle-reward-line");
    if (i === 0) {
      assert(rewards.indexOf("属性点 +1") >= 0 && rewards.indexOf("初猎灵石 +40") >= 0 && rewards.indexOf("灵气 +120") >= 0 && rewards.indexOf("青元草 +3") >= 0,
        "初猎馈赠应包含属性点、初猎灵石、灵气与青元草：" + rewards);
      assert(rewards.indexOf("灵石 +10") >= 0 && rewards.indexOf("战利灵气 +15") >= 0, "猎杀战利品应与初猎馈赠一起显示");
      assert(rewards.indexOf("术法 · 青木回春诀") >= 0 && rewards.indexOf("宝物 · 赤狐尾穗") >= 0, "初猎应显示术法与宝物奖励：" + rewards);
      const ending = await readText(cdp, ".battle-ending");
      assert(ending.indexOf("初猎归来，山民赠你") >= 0, "初猎结果应显示青岚山地图的馈赠文字");
      await cdp.evaluate("window.__initialHuntRewardText = document.querySelector('.battle-result-modal .battle-reward-line').textContent");
    } else {
      assert(rewards.indexOf("属性点") < 0 && rewards.indexOf("初猎灵石") < 0 && rewards.indexOf("青元草") < 0,
        "同一张地图再次猎杀不应重复发放初猎馈赠：" + rewards);
      assert(rewards.indexOf("术法 ·") < 0 && rewards.indexOf("赤狐尾穗") < 0, "已领的地图术法与专属宝物不应重复出现：" + rewards);
      assert(rewards.indexOf("灵石 +10") >= 0 && rewards.indexOf("战利灵气 +15") >= 0, "每次猎杀都应发本图战利品");
    }
    const log = await readText(cdp, "#battleLog");
    assert(log.indexOf("引气剑诀") >= 0, "实战应留下引气剑诀实录");
    await click(cdp, ".battle-result-modal .primary-btn");
    await waitNoModal(cdp);
  }
}

async function fightSect(cdp, expectedNames, titles) {
  for (let i = 0; i < expectedNames.length; i++) {
    await click(cdp, "[data-sect-card='waimen'] .chapter-btn");
    await waitFor(cdp, "!!document.querySelector('.battle-modal')", 8000);
    await sleep(260);
    const name = await readText(cdp, "#battleIntroTitle");
    assert(name === expectedNames[i], "外门第 " + (i + 1) + " 场对手应为 " + expectedNames[i] + "，实际 " + name);
    await click(cdp, '[data-action="start-sect"]');
    await waitFor(cdp, "!!document.querySelector('.battle-result-modal')", 8000);
    await sleep(320);
    const title = await readText(cdp, "#battleResultTitle");
    assert(title === titles[i], "第 " + (i + 1) + " 场结果应为 " + titles[i] + "，实际 " + title);
    if (i === 2) {
      const rewards = await readText(cdp, ".battle-reward-line");
      assert(rewards.indexOf("称号 · 外门魁首") >= 0 && rewards.indexOf("属性点 +1") >= 0, "夺魁奖励应包含称号与属性点");
      assert(rewards.indexOf("宗门贡献 +4") >= 0 && rewards.indexOf("夺魁贡献 +20") >= 0, "大比每胜与首夺魁应另给贡献：" + rewards);
    }
    await click(cdp, ".battle-result-modal .primary-btn");
    await waitNoModal(cdp);
  }
}

(async () => {
  const cdp = await connect();
  await waitFor(cdp, "document.documentElement.dataset.ready === 'true'", 10000);
  await sleep(350);
  const title = await cdp.evaluate("document.title");
  const viewport = await cdp.evaluate("({w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent})");
  const summary = { phase, title, viewport, checks: [] };

  if (phase === "first") {
    const initial = await getState(cdp);
    assert(initial.taps === 0 && initial.upgrades.breathing === 0 && initial.realm === 0,
      "应从全新存档开始（当前 taps=" + initial.taps + "，吐纳诀=" + initial.upgrades.breathing + "）");
    const origin = await chooseOrigin(cdp);
    assert(origin.attrEarned === 5, "初始属性点总得应为 5");
    summary.checks.push("开局三选一词条「" + origin.traits.id + "」；体魄 1、灵性 1，余 3 点");

    const navCount = await cdp.evaluate("document.querySelectorAll('.nav-btn').length");
    assert(navCount === 5, "底栏应有五个页签，实际 " + navCount);
    for (let i = 0; i < 60; i++) await click(cdp, "#breathBtn");
    await sleep(230);
    const afterTaps = await getState(cdp);
    assert(afterTaps.taps === 60, "应记录 60 次吐纳，实际 " + afterTaps.taps);
    assert(afterTaps.cultivation >= 24, "60 次吐纳应修为圆满");
    const firstBreak = await breakthrough(cdp, "炼气二层");
    assert(firstBreak.reward.indexOf("+2") >= 0, "首次破境应奖励 2 点属性点");
    assert(firstBreak.art && firstBreak.art.indexOf("引气剑诀") >= 0, "首次破境典仪应显示悟得的引气剑诀");
    const afterFirstBreak = await getState(cdp);
    assert(afterFirstBreak.realm === 1 && afterFirstBreak.attrs.free === 5, "破境后应有 5 点未分配属性 (" + JSON.stringify(afterFirstBreak.attrs) + ")");
    assert(afterFirstBreak.arts.learned.indexOf("qi_blade") >= 0 && afterFirstBreak.arts.equipped.indexOf("qi_blade") >= 0, "应自悟并运转引气剑诀");
    summary.checks.push("吐纳 60 次后破入炼气二层：" + firstBreak.reward + "；" + firstBreak.art);

    await clickNav(cdp, "adventure");
    assert((await cdp.evaluate("document.querySelectorAll('[data-chapter-card]').length")) === 6, "历练页应显示六卷");
    await allocate(cdp, "physique", 2);
    await allocate(cdp, "spirit", 3);
    const beforeFight = await getState(cdp);
    assert(beforeFight.attrs.free === 0 && beforeFight.attrs.physique === 3 && beforeFight.attrs.spirit === 4,
      "历练页加点应生效：" + JSON.stringify(beforeFight.attrs));
    // 地点历练：静修一次，领取奖励后按钮进入调息冷却。
    await click(cdp, "[data-chapter-card='qinglan'] [data-action=\"train-location\"]");
    await waitFor(cdp, "!!document.querySelector('.action-result-modal')", 8000);
    await sleep(280);
    assert((await readText(cdp, "#actionResultTitle")) === "静修所得", "静修应弹出所得结算");
    const trainRewards = await readText(cdp, ".action-result-modal .action-rewards");
    assert(trainRewards.indexOf("修为 +") >= 0 && trainRewards.indexOf("灵气 +") >= 0, "静修应奖励修为与灵气：" + trainRewards);
    await click(cdp, ".action-result-modal .primary-btn");
    await waitNoModal(cdp);
    const afterTrain = await getState(cdp);
    assert(afterTrain.adventure.trainings === 1 && afterTrain.cultivation > beforeFight.cultivation, "静修应记次并增加修为");
    assert(afterTrain.adventure.trainReadyAt > Date.now(), "静修后应有 2 分钟调息冷却");
    assert(await cdp.evaluate("document.querySelector('[data-chapter-card=\"qinglan\"] [data-action=\"train-location\"]').disabled"),
      "静修冷却中按钮应禁用");
    assert((await readText(cdp, "[data-chapter-card='qinglan'] [data-loc-cd='train']")).indexOf("调息") >= 0, "静修按钮应显示调息倒计时");
    // 寻宝一次：必得灵石并开始 3 分钟气机恢复。
    await click(cdp, "[data-chapter-card='qinglan'] [data-action=\"seek-location\"]");
    await waitFor(cdp, "!!document.querySelector('.action-result-modal')", 8000);
    await sleep(280);
    assert((await readText(cdp, "#actionResultTitle")) === "寻宝归来", "寻宝应弹出所得结算");
    const seekRewards = await readText(cdp, ".action-result-modal .action-rewards");
    assert(seekRewards.indexOf("灵石 +") >= 0, "寻宝必得灵石：" + seekRewards);
    const fortuneText = await readText(cdp, ".fortune-box");
    await click(cdp, ".action-result-modal .primary-btn");
    await waitNoModal(cdp);
    const afterSeek = await getState(cdp);
    assert(afterSeek.adventure.seeks === 1 && afterSeek.stones > afterTrain.stones, "寻宝应记次并增加灵石");
    assert(afterSeek.adventure.seekReadyAt > Date.now(), "寻宝后应有 3 分钟气机恢复");
    assert(await cdp.evaluate("document.querySelector('[data-chapter-card=\"qinglan\"] [data-action=\"seek-location\"]').disabled"),
      "寻宝冷却中按钮应禁用");
    summary.checks.push("地点静修得修为 " + Math.round((afterSeek.cultivation - beforeFight.cultivation) * 10) / 10 + "，寻宝得灵石 " + (afterSeek.stones - afterTrain.stones) +
      (fortuneText ? "，并遇机缘「" + ((fortuneText.match(/机缘 · ([^\n]+)/) || [])[1] || "") + "」" : ""));
    await click(cdp, "[data-chapter-card='qinglan'] [data-action=\"explore-adventure\"]");
    await waitFor(cdp, "!!document.querySelector('.battle-modal')", 8000);
    await sleep(260);
    const fleeEnemy = await readText(cdp, "#battleIntroTitle");
    assert(["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"].indexOf(fleeEnemy) >= 0, "首次探寻应随机遇到本卷四种野生妖物之一，实际 " + fleeEnemy);
    assert(await cdp.evaluate("!!document.querySelector('[data-action=\"fight-adventure\"]') && !!document.querySelector('[data-action=\"flee-adventure\"]')"),
      "遇怪弹层应提供「攻击」与「逃跑」按钮");
    await click(cdp, '[data-action="flee-adventure"]');
    await waitNoModal(cdp);
    const afterFlee = await getState(cdp);
    assert(afterFlee.adventure.gifted.qinglan === false && afterFlee.adventure.progress === undefined && afterFlee.adventure.attempts === 0 && afterFlee.adventure.flees === 1,
      "逃跑不应触发初猎馈赠或增加斗法尝试：" + JSON.stringify(afterFlee.adventure));
    summary.checks.push("首次遇怪「" + fleeEnemy + "」选择逃跑，未领初猎馈赠、未记胜场、属性点未变");
    await fightAdventure(cdp);
    const finalState = await getState(cdp);
    assert(finalState.realm === 1 && finalState.adventure.gifted.qinglan === true && finalState.adventure.wins === 3 && finalState.adventure.attempts === 3 && finalState.adventure.explorations === 4,
      "青岚山应已初猎并累计三胜，逃跑也记入探索：" + JSON.stringify(finalState.adventure));
    assert(finalState.adventure.progress === undefined && finalState.adventure.clears === undefined, "存档里不应再有副本进度/通关字段");
    assert(finalState.attrs.free >= 1 && finalState.attrEarned >= 8, "初猎应奖励 1 点属性点（若额外碰见属性机缘只会更多）");
    assert(finalState.traits.chosen === true && finalState.attrs.physique === 3 && finalState.attrs.spirit === 4, "词条与加点应保留");
    assert(finalState.adventure.flees === 1, "逃跑次数应保留");
    assert(JSON.stringify(finalState.arts.learned) === JSON.stringify(["qi_blade", "spring_heal"]), "应已悟得两门术法：" + JSON.stringify(finalState.arts));
    assert(JSON.stringify(finalState.arts.equipped) === JSON.stringify(["qi_blade", "spring_heal"]), "两门术法应自动运转");
    assert(finalState.treasures.owned.indexOf("redfox_tassel") >= 0, "初猎应获得赤狐尾穗");
    assert(finalState.treasures.equipped.accessory === "redfox_tassel" || finalState.treasures.equipped.accessory === "spirit_seal",
      "饰物栏应装备已拥有的赤狐尾穗或先掉落的聚灵小印：" + JSON.stringify(finalState.treasures.equipped));
    const overflow = await cdp.evaluate("document.documentElement.scrollWidth - innerWidth");
    assert(overflow <= 1, "历练页不应横向溢出");
    summary.checks.push("青岚山初猎获胜并继续猎杀至三胜：初猎馈赠 +1 属性点，获得青木回春诀与赤狐尾穗；后续两胜只发战利品");
    // 猎杀、寻宝所得灵石足够布置一阶聚灵阵（80 灵石）；在洞府请自己布置。
    assert(finalState.stones >= 80, "寻宝与狩猎所得应至少够布置一阶聚灵阵，实际灵石 " + finalState.stones);
    await clickNav(cdp, "cave");
    assert((await cdp.evaluate("document.querySelectorAll('[data-action=\"cave-mode\"]').length")) === 2,
      "进洞府应先显示「修炼」与「炼器」两择");
    await click(cdp, '[data-action="cave-mode"][data-mode="cultivation"]');
    await sleep(320);
    assert(await cdp.evaluate("!!document.querySelector('[data-action=\"build-formation\"][data-method=\"self\"]:not(:disabled)')"),
      "一阶聚灵阵「自己布置」应可用（80 灵石、无境界门槛）");
    await click(cdp, '[data-action="build-formation"][data-method="self"]');
    await sleep(450);
    const afterFormation = await getState(cdp);
    assert(afterFormation.formation.level === 1 && afterFormation.stones === finalState.stones - 80,
      "自己布置一阶聚灵阵应扣 80 灵石并升至一阶：" + JSON.stringify({ formation: afterFormation.formation, stones: afterFormation.stones }));
    assert((await readText(cdp, "[data-formation-bonus]")) === "+20%", "一阶聚灵阵应显示修炼速度加成 +20%");
    assert((await readText(cdp, "[data-formation-tag]")).indexOf("一阶聚灵阵") >= 0, "洞府应显示一阶聚灵阵");
    summary.checks.push("以自己布置方式建成一阶聚灵阵：消耗 80 灵石，修炼速度加成 +20%");
    assert(afterFormation.cultivating === false, "布阵属于外事，成功后应停止修炼");
    await cdp.evaluate("window.scrollTo(0,0)");
    await clickNav(cdp, "practice");
    const pausedUi = await cdp.evaluate("({ paused: document.querySelector('.hero-wrap').classList.contains('is-paused'), stateDisabled: document.querySelector('#meditationState').disabled, qiRate: document.querySelector('#resQiRate').textContent })");
    assert(pausedUi.paused && !pausedUi.stateDisabled && pausedUi.qiRate.indexOf("+0") >= 0,
      "停功后修行页应显示已停功、+0/息与可点击的继续修炼：" + JSON.stringify(pausedUi));
    await click(cdp, "#meditationState");
    await sleep(550);
    const afterResume = await getState(cdp);
    assert(afterResume.cultivating === true, "点「继续修炼」后应恢复自动聚气");
    summary.checks.push("洞府布阵成功后修行页自动停功（+0/息、光点暂停），点继续修炼恢复；版本 1.6.0");
    summary.state = {
      taps: finalState.taps, realm: finalState.realm, trait: finalState.traits.id, attrs: finalState.attrs,
      adventure: afterFormation.adventure, arts: afterFormation.arts, treasures: afterFormation.treasures,
      formation: afterFormation.formation, stones: afterFormation.stones, qi: afterFormation.qi, herbs: afterFormation.herbs
    };
  } else if (phase === "persist") {
    const state = await getState(cdp);
    assert(state.taps === 60, "重开后应保留 60 次吐纳，实际 " + state.taps);
    assert(state.realm === 1, "重开后应保留炼气二层，实际 realm=" + state.realm);
    assert(state.traits.chosen === true && state.attrs.physique === 3 && state.attrs.spirit === 4 && state.attrs.free >= 1,
      "重开后词条与加点不符：" + JSON.stringify(state.attrs));
    assert(state.adventure.gifted.qinglan === true && state.adventure.progress === undefined && state.adventure.clears === undefined, "重开后应保留青岚山初猎并保持无副本字段");
    assert(state.adventure.wins === 3 && state.attrEarned >= 8, "重开后应保留胜场与属性点总得");
    assert(state.adventure.flees === 1, "重开后应保留逃跑次数");
    assert(state.adventure.trainings === 1 && state.adventure.seeks === 1, "重开后应保留静修与寻宝次数");
    assert(state.formation.level === 1, "重开后应保留一阶聚灵阵");
    assert(JSON.stringify(state.arts.learned) === JSON.stringify(["qi_blade", "spring_heal"]), "重开后应保留两门术法");
    assert(JSON.stringify(state.arts.equipped) === JSON.stringify(["qi_blade", "spring_heal"]), "重开后应保留术法装配");
    assert(state.treasures.owned.indexOf("redfox_tassel") >= 0, "重开后应保留赤狐尾穗");
    assert(state.treasures.equipped.accessory === "redfox_tassel" || state.treasures.equipped.accessory === "spirit_seal",
      "重开后应保留饰物栏装备");
    const noModal = await cdp.evaluate("!document.querySelector('#modalRoot').children.length");
    assert(noModal, "重开后不应再次弹出择词条或闭关弹层");
    const quick = await cdp.evaluate("({ title: document.querySelector('#realmName').textContent, badgeHidden: document.querySelector('#advBadge').hidden, badge: document.querySelector('#advBadge').textContent })");
    assert(quick.title === "炼气二层", "重开后首页应渲染炼气二层");
    assert(quick.badgeHidden === false && Number(quick.badge) === state.attrs.free && state.attrs.free >= 1, "重开后历练角标应显示未分配属性点");
    summary.checks.push("强停重开：原生 SharedPreferences 读回炼气二层、词条、属性点、术法、宝物、静修/寻宝/猎杀计数、青岚山初猎馈赠与一阶聚灵阵");
    summary.state = { taps: state.taps, realm: state.realm, trait: state.traits.id, attrs: state.attrs, adventure: state.adventure, arts: state.arts, treasures: state.treasures, formation: state.formation, stones: state.stones };
  } else if (phase === "sect") {
    const before = await getState(cdp);
    assert(before.realm === 1 && before.adventure.gifted.qinglan === true, "sect 阶段要求先完成 first 阶段的青岚山初猎并重开");
    let taps = 0;
    for (; taps < 260; taps++) {
      if (await cdp.evaluate("!document.querySelector('#breakBtn').disabled")) break;
      await click(cdp, "#breathBtn");
    }
    assert(taps < 260, "连续吐纳未能攒满炼气三层修为");
    await sleep(220);
    const secondBreak = await breakthrough(cdp, "炼气三层");
    const afterBreak = await getState(cdp);
    assert(afterBreak.realm === 2 && afterBreak.attrs.free === before.attrs.free + 2, "二破后应为炼气三层且未分配点比先前多 2 点");
    await clickNav(cdp, "sect");
    await sleep(380);
    assert((await cdp.evaluate("document.querySelectorAll('.sect-task').length")) === 5, "宗门默认应显示五件任务");
    assert((await readText(cdp, ".sect-rank-card")).indexOf("记名弟子") >= 0, "初入宗门大比前应为记名弟子");
    await click(cdp, '[data-action="sect-tab"][data-tab="duels"]');
    await sleep(320);
    assert((await cdp.evaluate("document.querySelectorAll('[data-sect-card]').length")) === 5, "宗门大比应显示五座擂台");
    const pointsToAllocate = afterBreak.attrs.free;
    const physAdd = Math.floor(pointsToAllocate / 3);
    await clickNav(cdp, "character");
    for (let i = 0; i < pointsToAllocate; i++) {
      await allocate(cdp, i < physAdd ? "physique" : "spirit", 1, "#characterContent");
    }
    await clickNav(cdp, "sect");
    await sleep(320);
    const beforeFight = await getState(cdp);
    assert(beforeFight.attrs.free === 0 && beforeFight.attrs.physique === before.attrs.physique + physAdd && beforeFight.attrs.spirit === before.attrs.spirit + pointsToAllocate - physAdd,
      "宗门加点应生效：" + JSON.stringify(beforeFight.attrs));
    await fightSect(cdp, ["陆青禾", "周铁山", "苏晚照"], ["胜 · 陆青禾", "胜 · 周铁山", "夺魁 · 外门魁首"]);
    const finalState = await getState(cdp);
    assert(finalState.realm === 2 && finalState.sect.progress.waimen === 3 && finalState.sect.clears === 1, "外门小比应已夺魁");
    assert(finalState.attrs.free === 1 && finalState.attrEarned >= 11, "外门夺魁应奖励 1 点属性点");
    assert(finalState.adventure.gifted.qinglan === true && finalState.sect.wins === 3, "地图初猎与宗门胜场应保留");
    assert(finalState.treasures.owned.indexOf("outer_jade_token") >= 0, "外门夺魁应获得外门青玉令");
    assert(finalState.sect.contribution === 32 && finalState.sect.earnedContribution === 32,
      "外门三连胜（每胜 +4 贡献）并首夺魁（+20）应累计 32 贡献：" + JSON.stringify(finalState.sect));
    // 历练页可能停留在云游子页；人物页的档案头始终由 renderAll 重建，用其核对称号。
    const headText = await readText(cdp, ".character-card .profile-head");
    assert(headText && headText.indexOf("外门魁首") >= 0, "夺魁后人物页称号应更新为外门魁首");
    assert((await cdp.evaluate("document.querySelector('.sect-rank-card').getAttribute('data-sect-rank')")) === "outer",
      "外门夺魁后弟子品阶应晋升外门弟子");
    const overflow = await cdp.evaluate("document.documentElement.scrollWidth - innerWidth");
    assert(overflow <= 1, "宗门大比页不应横向溢出");
    // 任务榜接取一件差事；贡献阁五件宝物可见，当前贡献 32 不足 60，不可兑换。
    await click(cdp, '[data-action="sect-tab"][data-tab="tasks"]');
    await sleep(350);
    assert((await cdp.evaluate("document.querySelectorAll('.sect-task').length")) === 5, "任务榜应列出五件差事");
    await click(cdp, "[data-task-card='patrol'] .task-btn");
    await sleep(300);
    const afterTask = await getState(cdp);
    assert(afterTask.sect.tasks.patrol.active === true && afterTask.sect.tasks.patrol.progress === 0, "应成功接取巡山猎妖");
    assert(await cdp.evaluate("document.querySelector('[data-task-card=\"patrol\"] .task-btn').disabled"), "已接取但未完成的差事按钮应禁用");
    await click(cdp, '[data-action="sect-tab"][data-tab="shop"]');
    await sleep(320);
    assert((await cdp.evaluate("document.querySelectorAll('[data-shop-item]').length")) === 5, "贡献阁应陈列五件独有宝物");
    assert((await readText(cdp, "[data-shop-item='sect_crest'] .entry-btn")).indexOf("贡献不足") >= 0 && 32 < 60, "32 贡献尚不足以兑换 60 贡献的宗徽");
    await click(cdp, '[data-action="sect-tab"][data-tab="tasks"]');
    await sleep(320);
    summary.checks.push("吐纳 " + taps + " 次后破入炼气三层：" + secondBreak.reward);
    summary.checks.push("宗门大比·外门小比三连胜夺魁，称号「外门魁首」，余 1 点属性");
    summary.checks.push("宗门贡献 32、品阶外门弟子；任务榜接取巡山猎妖成功；贡献阁五件宝物可见");
    summary.state = {
      taps: finalState.taps, realm: finalState.realm, trait: finalState.traits.id, attrs: finalState.attrs,
      adventure: finalState.adventure, sect: afterTask.sect, title: "外门魁首", rank: "外门弟子",
      qi: finalState.qi, herbs: finalState.herbs
    };
  } else {
    throw new Error("未知阶段：" + phase);
  }

  if (process.env.ANDROID_SHOT_PATH) {
    const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(path.resolve(process.env.ANDROID_SHOT_PATH)), { recursive: true });
    fs.writeFileSync(path.resolve(process.env.ANDROID_SHOT_PATH), Buffer.from(shot.data, "base64"));
    summary.screenshot = process.env.ANDROID_SHOT_PATH;
  }
  assert(cdp.events.exceptions.length === 0, "页面不应抛出异常：" + cdp.events.exceptions.join("\n"));
  summary.consoleErrors = cdp.events.logs;
  console.log(JSON.stringify(summary, null, 2));
  cdp.close();
})().catch((err) => {
  console.error(err.stack || String(err));
  process.exit(1);
});
