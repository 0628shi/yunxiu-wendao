/*
 * 真机 / 模拟器 Android WebView 的 CDP 冒烟脚本（debug 构建）。
 * 用法：
 *   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *   node tools/android-e2e.cjs first   # 全新安装后：吐纳 16 次、参悟吐纳诀一重
 *   # 强制停止并重新打开应用（重新转发端口）
 *   node tools/android-e2e.cjs persist # 验证 SharedPreferences 原生存档仍然存在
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
    assert(title.indexOf("炼气一层") >= 0, "初始境界应为炼气一层");
    for (let i = 0; i < 16; i++) await click(cdp, "#breathBtn");
    await sleep(220);
    const afterTaps = await getState(cdp);
    assert(afterTaps.taps === 16, "应记录 16 次吐纳，实际 " + afterTaps.taps);
    assert(afterTaps.qi >= 16, "16 次吐纳应得至少 16 灵气，实际 " + afterTaps.qi);
    assert(afterTaps.cultivation >= 6, "16 次吐纳应得修为，实际 " + afterTaps.cultivation);
    summary.checks.push("吐纳 16 次：灵气 " + afterTaps.qi.toFixed(1) + "，修为 " + afterTaps.cultivation.toFixed(1));

    await click(cdp, '.nav-btn[data-tab="scrolls"]');
    await waitFor(cdp, "!document.querySelector('#page-scrolls').hidden");
    await sleep(420);
    const heading = await cdp.evaluate("document.querySelector('#scrollsTitle').textContent");
    assert(heading === "功法", "应切换到功法页");
    await click(cdp, '[data-action="buy-upgrade"][data-key="breathing"]');
    await sleep(280);
    const afterBuy = await getState(cdp);
    assert(afterBuy.upgrades.breathing === 1, "应参悟吐纳诀第一重");
    assert(afterBuy.qi < afterTaps.qi + 1.5 - 12, "参悟应扣除 12 灵气");
    const levelText = await cdp.evaluate("document.querySelector('[data-upgrade-card=\"breathing\"] [data-upgrade-level]').textContent");
    assert(levelText === "第 1 重", "界面应显示第 1 重，实际 " + levelText);
    const overflow = await cdp.evaluate("document.documentElement.scrollWidth - innerWidth");
    assert(overflow <= 1, "功法页不应横向溢出");
    summary.checks.push("切页并参悟吐纳诀：qi=" + afterBuy.qi.toFixed(1) + "，等级=" + afterBuy.upgrades.breathing);
    summary.state = { taps: afterBuy.taps, realm: afterBuy.realm, qi: afterBuy.qi, upgrades: afterBuy.upgrades };
  } else if (phase === "persist") {
    const state = await getState(cdp);
    assert(state.taps === 16, "重开后应保留 16 次吐纳，实际 " + state.taps);
    assert(state.upgrades.breathing === 1, "重开后应保留吐纳诀第 1 重，实际 " + state.upgrades.breathing);
    assert(state.realm === 0, "境界应保留为炼气一层");
    const quick = await cdp.evaluate("({ title: document.querySelector('#realmName').textContent, speech: window.YunxiuAndroid ? 'bridge-present' : 'bridge-missing' })");
    assert(quick.title === "炼气一层", "重开后首页应渲染炼气一层");
    summary.checks.push("强停重开：原生 SharedPreferences 存档读回成功");
    summary.state = { taps: state.taps, realm: state.realm, qi: state.qi, upgrades: state.upgrades };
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
