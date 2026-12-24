/*
 * 真机 / 模拟器 Android WebView 的 CDP 冒烟脚本（debug 构建）。
 * 用法：
 *   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *   node tools/android-e2e.cjs first    # 全新安装后：择词条、初始加点、两次破境、山外除祟卷一
 *   # 强制停止并重新打开应用（重新转发端口）
 *   node tools/android-e2e.cjs persist  # 验证原生存档恢复炼气二层、词条、属性与除祟进度
 *   node tools/android-e2e.cjs sect     # 接续存档：突破炼气三层、加点并夺外门魁首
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
  assert(title === expectedTitle, "破境标题应为 " + expectedTitle + "，实际 " + title);
  assert(reward && reward.indexOf("属性点") >= 0, "破境典仪应显示属性点奖励");
  await click(cdp, ".breakthrough-modal .primary-btn");
  await waitNoModal(cdp);
  return { title, reward };
}

async function allocate(cdp, attr, count) {
  for (let i = 0; i < count; i++) {
    await click(cdp, `[data-action="allocate-attr"][data-attr="${attr}"]`);
    await sleep(140);
  }
}

async function fightAdventure(cdp, expectedNames, titles) {
  for (let i = 0; i < expectedNames.length; i++) {
    await click(cdp, "[data-chapter-card='qinglan'] .chapter-btn");
    await waitFor(cdp, "!!document.querySelector('.battle-modal')", 8000);
    await sleep(260);
    const name = await readText(cdp, "#battleIntroTitle");
    assert(name === expectedNames[i], "山外第 " + (i + 1) + " 战对手应为 " + expectedNames[i] + "，实际 " + name);
    await click(cdp, '[data-action="start-adventure"]');
    await waitFor(cdp, "!!document.querySelector('.battle-result-modal')", 8000);
    await sleep(320);
    const title = await readText(cdp, "#battleResultTitle");
    assert(title === titles[i], "第 " + (i + 1) + " 战结果应为 " + titles[i] + "，实际 " + title);
    if (i === 2) {
      const ending = await readText(cdp, ".battle-ending");
      const rewards = await readText(cdp, ".battle-reward-line");
      assert(ending.indexOf("白面狐妖伏在松根下") >= 0, "终战应显示狐影散尽的剧情");
      assert(rewards.indexOf("属性点 +1") >= 0 && rewards.indexOf("灵气 +120") >= 0, "首通奖励应包含属性点与灵气");
    } else if (await cdp.evaluate("!!document.querySelector('.battle-reward-line')")) {
      throw new Error("未通关章节不应提前发放首通奖励");
    }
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
    const afterFirstBreak = await getState(cdp);
    assert(afterFirstBreak.realm === 1 && afterFirstBreak.attrs.free === 5, "破境后应有 5 点未分配属性 (" + JSON.stringify(afterFirstBreak.attrs) + ")");
    summary.checks.push("吐纳 60 次后破入炼气二层：" + firstBreak.reward);

    await clickNav(cdp, "adventure");
    assert((await cdp.evaluate("document.querySelectorAll('[data-chapter-card]').length")) === 6, "历练页应显示六卷");
    await allocate(cdp, "physique", 2);
    await allocate(cdp, "spirit", 3);
    const beforeFight = await getState(cdp);
    assert(beforeFight.attrs.free === 0 && beforeFight.attrs.physique === 3 && beforeFight.attrs.spirit === 4,
      "历练页加点应生效：" + JSON.stringify(beforeFight.attrs));
    await fightAdventure(cdp, ["赤尾小狐", "守谷山魈", "白面狐妖"], ["胜 · 赤尾小狐", "胜 · 守谷山魈", "了结 · 青岚狐影"]);
    const finalState = await getState(cdp);
    assert(finalState.realm === 1 && finalState.adventure.progress.qinglan === 3 && finalState.adventure.clears === 1, "山外除祟卷一应已了结");
    assert(finalState.attrs.free === 1 && finalState.attrEarned === 8, "首通应奖励 1 点属性点");
    assert(finalState.traits.chosen === true && finalState.attrs.physique === 3 && finalState.attrs.spirit === 4, "词条与加点应保留");
    const overflow = await cdp.evaluate("document.documentElement.scrollWidth - innerWidth");
    assert(overflow <= 1, "历练页不应横向溢出");
    summary.checks.push("山外除祟卷一三战全胜；首通 +1 属性点，余 1 点；灵气与灵草已入账");
    summary.state = {
      taps: finalState.taps, realm: finalState.realm, trait: finalState.traits.id, attrs: finalState.attrs,
      adventure: finalState.adventure, qi: finalState.qi, herbs: finalState.herbs
    };
  } else if (phase === "persist") {
    const state = await getState(cdp);
    assert(state.taps === 60, "重开后应保留 60 次吐纳，实际 " + state.taps);
    assert(state.realm === 1, "重开后应保留炼气二层，实际 realm=" + state.realm);
    assert(state.traits.chosen === true && state.attrs.physique === 3 && state.attrs.spirit === 4 && state.attrs.free === 1,
      "重开后词条与加点不符：" + JSON.stringify(state.attrs));
    assert(state.adventure.progress.qinglan === 3 && state.adventure.clears === 1, "重开后应保留山外除祟进度");
    assert(state.adventure.wins === 3 && state.attrEarned === 8, "重开后应保留胜场与属性点总得");
    const noModal = await cdp.evaluate("!document.querySelector('#modalRoot').children.length");
    assert(noModal, "重开后不应再次弹出择词条或闭关弹层");
    const quick = await cdp.evaluate("({ title: document.querySelector('#realmName').textContent, badgeHidden: document.querySelector('#advBadge').hidden, badge: document.querySelector('#advBadge').textContent })");
    assert(quick.title === "炼气二层", "重开后首页应渲染炼气二层");
    assert(quick.badgeHidden === false && quick.badge === "1", "重开后历练角标应显示 1 点未分配");
    summary.checks.push("强停重开：原生 SharedPreferences 读回炼气二层、词条、属性点与除祟进度");
    summary.state = { taps: state.taps, realm: state.realm, trait: state.traits.id, attrs: state.attrs, adventure: state.adventure };
  } else if (phase === "sect") {
    const before = await getState(cdp);
    assert(before.realm === 1 && before.adventure.progress.qinglan === 3, "sect 阶段要求先完成 first 阶段并重开");
    let taps = 0;
    for (; taps < 260; taps++) {
      if (await cdp.evaluate("!document.querySelector('#breakBtn').disabled")) break;
      await click(cdp, "#breathBtn");
    }
    assert(taps < 260, "连续吐纳未能攒满炼气三层修为");
    await sleep(220);
    const secondBreak = await breakthrough(cdp, "炼气三层");
    const afterBreak = await getState(cdp);
    assert(afterBreak.realm === 2 && afterBreak.attrs.free === 3, "二破后应为炼气三层且余 3 点属性");
    await clickNav(cdp, "adventure");
    await click(cdp, '[data-action="adventure-mode"][data-mode="sect"]');
    await sleep(380);
    assert((await cdp.evaluate("document.querySelectorAll('[data-sect-card]').length")) === 5, "宗门大比应显示五座擂台");
    await allocate(cdp, "physique", 1);
    await allocate(cdp, "spirit", 2);
    const beforeFight = await getState(cdp);
    assert(beforeFight.attrs.free === 0 && beforeFight.attrs.physique === 4 && beforeFight.attrs.spirit === 6,
      "宗门加点应生效：" + JSON.stringify(beforeFight.attrs));
    await fightSect(cdp, ["陆青禾", "周铁山", "苏晚照"], ["胜 · 陆青禾", "胜 · 周铁山", "夺魁 · 外门魁首"]);
    const finalState = await getState(cdp);
    assert(finalState.realm === 2 && finalState.sect.progress.waimen === 3 && finalState.sect.clears === 1, "外门小比应已夺魁");
    assert(finalState.attrs.free === 1 && finalState.attrEarned === 11, "外门夺魁应奖励 1 点属性点");
    assert(finalState.adventure.clears === 1 && finalState.sect.wins === 3, "山外胜场与宗门胜场应保留");
    const headText = await readText(cdp, ".adventurer-head");
    assert(headText.indexOf("外门魁首") >= 0, "夺魁后角色称号应更新为外门魁首");
    const overflow = await cdp.evaluate("document.documentElement.scrollWidth - innerWidth");
    assert(overflow <= 1, "宗门大比页不应横向溢出");
    summary.checks.push("吐纳 " + taps + " 次后破入炼气三层：" + secondBreak.reward);
    summary.checks.push("宗门大比·外门小比三连胜夺魁，称号「外门魁首」，余 1 点属性");
    summary.state = {
      taps: finalState.taps, realm: finalState.realm, trait: finalState.traits.id, attrs: finalState.attrs,
      adventure: finalState.adventure, sect: finalState.sect, title: "外门魁首", qi: finalState.qi, herbs: finalState.herbs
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
