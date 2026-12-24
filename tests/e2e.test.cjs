"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const engine = require("../app/src/main/assets/www/engine.js");
const { Game, REALMS, TRAVELS } = engine;
const { startServer, stopServer } = require("./helpers/static-server.cjs");

const SAVE_KEY = "yunxiu-wendao-save-v1";
const SHOT_DIR = path.join(__dirname, "..", "test-results");
let server;
let baseUrl;
let browser;

before(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const started = await startServer();
  server = started.server;
  baseUrl = started.baseUrl;
  const channel = process.env.PW_CHANNEL || (process.platform === "win32" ? "msedge" : "bundled");
  const launchOptions = { headless: true };
  if (channel !== "bundled") launchOptions.channel = channel;
  browser = await chromium.launch(launchOptions);
});

after(async () => {
  if (browser) await browser.close();
  if (server) await stopServer(server);
});

function makeSave(mutate) {
  const now = Date.now();
  const state = Game.createState(now);
  state.lastTick = now;
  if (mutate) mutate(state, now, engine);
  return state;
}

async function openPage(options) {
  options = options || {};
  const context = await browser.newContext({
    viewport: options.viewport || { width: 393, height: 851 },
    deviceScaleFactor: 2,
    locale: "zh-CN",
    colorScheme: "light",
    reducedMotion: options.reducedMotion || "no-preference"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console: " + msg.text()); });
  page.on("requestfailed", (req) => errors.push("requestfailed: " + req.url()));
  await page.goto(baseUrl, { waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

async function settle(page, ms) {
  await page.waitForTimeout(ms === undefined ? 420 : ms);
}

async function seed(page, save, expectOffline) {
  // 旧页面在 pagehide 时会写回存档，所以把种子放在 sessionStorage，
  // 由下一次导航最早执行的初始化脚本写入 localStorage。
  await page.evaluate(([key, value]) => {
    sessionStorage.setItem("__yunxiu_e2e_seed__", JSON.stringify([key, value]));
  }, [SAVE_KEY, JSON.stringify(save)]);
  await page.addInitScript(() => {
    const raw = sessionStorage.getItem("__yunxiu_e2e_seed__");
    if (!raw) return;
    try {
      const [key, value] = JSON.parse(raw);
      localStorage.setItem(key, value);
      sessionStorage.removeItem("__yunxiu_e2e_seed__");
    } catch (err) { /* ignore malformed seed */ }
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await page.evaluate(() => document.fonts.ready);
  if (!expectOffline) {
    assert.equal(await page.locator(".modal-backdrop").count(), 0, "意外弹出了弹层");
  }
  await settle(page, 180);
}

async function tapBreath(page, times) {
  for (let i = 0; i < (times || 1); i++) {
    // 吐纳珠有持续的呼吸缩放动画，强制点击可避免等待 "元素静止"。
    await page.locator("#breathBtn").click({ force: true });
  }
}

async function saved(page) {
  await page.evaluate(() => window.YunxiuApp.saveNow());
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
}

async function nav(page, tab) {
  await page.locator(`.nav-btn[data-tab="${tab}"]`).click();
  await settle(page);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(SHOT_DIR, name), animations: "disabled" });
}

async function closeWithCleanErrors(ctx) {
  assert.deepEqual(ctx.errors, [], "页面不应出现脚本或资源错误");
  await ctx.context.close();
}

test("首页：离线字体、首屏关键元素、吐纳与四个页签", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  assert.match(await page.title(), /云岫问道 · 炼气一层/);
  assert.equal(await page.locator("#realmName").textContent(), "炼气一层");
  assert.equal(await page.locator("#chapterLabel").textContent(), "炼气");
  assert.equal(await page.locator("#breakBtn").isDisabled(), true);
  assert.match(await page.locator("#breakBtn").textContent(), /修为未满 · 尚需/);
  assert.equal(await page.locator("#breathBtn").isVisible(), true);
  assert.equal(await page.locator("#guideTip").isVisible(), true);
  assert.equal(await page.evaluate(() => document.fonts.check('16px "Noto Serif SC"')), true);
  const metrics = await page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      innerWidth, innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      mainScrollWidth: document.querySelector("#mainScroll").scrollWidth,
      mainClientWidth: document.querySelector("#mainScroll").clientWidth,
      breakBottom: rect("#breakBtn").bottom,
      navTop: rect(".bottom-nav").top,
      orb: rect("#breathBtn"),
      guide: rect("#guideTip")
    };
  });
  assert.ok(metrics.scrollWidth <= metrics.innerWidth, "页面不应横向滚动");
  assert.ok(metrics.mainScrollWidth <= metrics.mainClientWidth, "主滚动区不应横向溢出");
  assert.ok(metrics.breakBottom <= metrics.navTop, "破境按钮在首屏内可见");
  assert.ok(metrics.orb.top >= 0 && metrics.orb.left >= 0 && metrics.orb.right <= metrics.innerWidth);
  await screenshot(page, "01-home-initial.png");

  await tapBreath(page, 5);
  await settle(page, 150);
  const afterTaps = await saved(page);
  assert.equal(afterTaps.taps, 5);
  assert.ok(afterTaps.qi >= 5, "五次吐纳应得灵气");
  assert.ok(afterTaps.cultivation >= 2.0, "五次吐纳应得修为");
  assert.match(await page.locator("#orbGain").textContent(), /^\+1 灵气/);

  // 刷新后进度仍在（localStorage 持久化）。
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await settle(page, 250);
  assert.equal((await saved(page)).taps, 5, "刷新后吐纳次数不丢失");
  assert.equal(await page.locator(".modal-backdrop").count(), 0);

  assert.equal(await page.locator(".nav-btn").count(), 4);
  for (const [tab, marker] of [
    ["scrolls", "#scrollsTitle"], ["cave", "#caveContent"], ["travel", "#travelContent"], ["practice", "#realmName"]
  ]) {
    await nav(page, tab);
    assert.equal(await page.locator(`.page[data-page="${tab}"]`).isVisible(), true, tab + " 页应显示");
    assert.equal(await page.locator(marker).isVisible(), true, tab + " 标记应可见");
    assert.equal(await page.locator(`.nav-btn[data-tab="${tab}"]`).getAttribute("aria-current"), "page");
  }
  await nav(page, "scrolls");
  assert.equal(await page.locator("#upgradeList .upgrade-card").count(), 4);
  await nav(page, "cave");
  assert.match(await page.locator("#caveContent").textContent(), /竹隐小庐，尚待君开/);
  await nav(page, "travel");
  assert.match(await page.locator("#travelContent").textContent(), /山外青山，尚待启程/);

  // Android 返回键调用：子页回首页，首页交还给系统。
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
  assert.equal(await page.evaluate(() => window.YunxiuApp.getTab()), "practice");
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), false);
  await closeWithCleanErrors(ctx);
});

test("破境：修为盈满后亲自叩问天门，炼气二层开启洗髓经", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => { s.cultivation = 23.7; s.qi = 30; }));
  await tapBreath(page);
  await page.waitForFunction(() => !document.querySelector("#breakBtn").disabled);
  assert.match(await page.locator("#breakLabel").textContent(), /叩问天门 · 破入炼气二层/);
  assert.equal(await page.locator("#cultivationCard").evaluate((el) => el.classList.contains("is-ready")), true);
  await screenshot(page, "02-break-ready.png");
  await page.locator("#breakBtn").click();
  await page.waitForSelector(".breakthrough-modal");
  assert.equal(await page.locator(".ceremony-title").textContent(), "炼气二层");
  assert.match(await page.locator(".ceremony-quote").textContent(), /经脉渐通/);
  assert.match(await page.locator(".ceremony-meta").textContent(), /第 2 境/);
  await screenshot(page, "03-breakthrough-ceremony.png");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), "true", "弹层打开时背景应被无障碍树隐藏");
  await page.locator(".breakthrough-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  assert.equal(await page.locator("#realmName").textContent(), "炼气二层");
  assert.equal(await page.locator("#chapterLabel").textContent(), "炼气");
  assert.equal(await page.locator("#guideTip").isVisible(), false, "首次破境后收起引导");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);
  const state = await saved(page);
  assert.equal(state.realm, 1);
  assert.equal(state.breakthroughs, 1);
  assert.ok(state.cultivation < 2, "破境后扣除上一境所需修为");
  assert.equal(state.journal[0].title, "破境 · 炼气二层");

  await nav(page, "scrolls");
  const wash = page.locator("[data-upgrade-card='marrow']");
  assert.equal(await wash.evaluate((el) => el.classList.contains("is-locked")), false);
  assert.equal(await wash.locator("[data-upgrade-level]").textContent(), "尚未参悟");
  assert.match(await wash.locator("[data-upgrade-effect]").textContent(), /修为获取：\+0% → \+2%/);
  const turtle = page.locator("[data-upgrade-card='turtle']");
  assert.equal(await turtle.evaluate((el) => el.classList.contains("is-locked")), true);
  assert.match(await turtle.locator("[data-action='buy-upgrade']").textContent(), /炼气三层开启/);
  assert.equal(await turtle.locator("[data-action='buy-upgrade']").isDisabled(), true);
  await closeWithCleanErrors(ctx);
});

test("功法与灵田：参悟扣费、灵田收成续种、春雨诀升级", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 1;
    s.qi = 500;
    s.herbs = 3;
    s.garden.plots = s.garden.plots.map(() => ({ plantedAt: now - 121000, readyAt: now - 1000 }));
  }));
  await nav(page, "scrolls");
  const breath = page.locator("[data-upgrade-card='breathing']");
  assert.match(await breath.locator(".effect-line").textContent(), /每次吐纳：\+1\.26 → \+2\.08 灵气/);
  const buyBreath = breath.locator("[data-action='buy-upgrade']");
  assert.match(await buyBreath.textContent(), /参悟 · 12 灵气/);
  assert.equal(await buyBreath.isEnabled(), true);
  await buyBreath.click();
  await settle(page);
  let state = await saved(page);
  assert.equal(state.upgrades.breathing, 1);
  assert.ok(state.qi >= 488 && state.qi < 491, "参悟扣除 12 灵气，期间仍自行聚气");
  assert.equal(await breath.locator("[data-upgrade-level]").textContent(), "第 1 重");
  assert.match(await breath.locator("[data-upgrade-effect]").textContent(), /\+2\.08 → \+2\.9 灵气/);
  assert.match(await breath.locator("[data-action='buy-upgrade']").textContent(), /参悟 · 19 灵气/);
  await screenshot(page, "04-scrolls.png");

  // 洗髓经在第 1 重后也买得起，且效果为 +2% 修为获取。
  const wash = page.locator("[data-upgrade-card='marrow']");
  await wash.locator("[data-action='buy-upgrade']").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.upgrades.marrow, 1);
  assert.ok(state.qi >= 416 && state.qi < 421, "洗髓经扣除 72 灵气");
  await nav(page, "cave");
  assert.equal(await page.locator("[data-plot][data-stage='ready']").count(), 3);
  assert.match(await page.locator("#tendBtn").textContent(), /收成并续种 · 3 畦可采/);
  await screenshot(page, "05-cave-ready.png");
  await page.locator("#tendBtn").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.herbs, 9, "原有 3 株 + 三畦共 6 株");
  assert.equal(state.garden.harvests, 3);
  assert.equal(await page.locator("[data-plot][data-stage='growing']").count(), 3);
  assert.match(await page.locator("#tendBtn").textContent(), /灵草生长中/);
  assert.equal(await page.locator("#tendBtn").isDisabled(), true);
  const upGarden = page.locator("[data-action='upgrade-garden']");
  assert.match(await upGarden.textContent(), /参悟 · 草 ×4/);
  await upGarden.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.garden.level, 1);
  assert.equal(state.herbs, 5);
  assert.equal(await page.locator("[data-garden-up-level]").textContent(), "春雨诀 · 第 1 重");
  assert.match(await page.locator("[data-garden-grow]").textContent(), /^110$/);
  assert.match(await page.locator("[data-herbs]").textContent(), /^5$/);
  await closeWithCleanErrors(ctx);
});

test("丹房与破境丹：永久药力、资源校验、筑基关口", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => { s.realm = 2; s.qi = 5000; s.herbs = 100; }));
  await nav(page, "cave");
  assert.equal(await page.locator("[data-recipe]").count(), 2);
  const qiRecipe = page.locator("[data-recipe='qi']");
  assert.match(await qiRecipe.locator("[data-pill-cost]").textContent(), /青元草 3 · 灵气 45/);
  await qiRecipe.locator("[data-action='craft-pill']").click();
  await settle(page);
  let state = await saved(page);
  assert.equal(state.pills.qi, 1);
  assert.ok(state.qi >= 4955 && state.qi < 4961, "炼制聚气丹扣除 45 灵气，在线聚气保留零头");
  assert.equal(state.herbs, 97);
  assert.equal(await qiRecipe.locator("[data-pill-count]").textContent(), "已服 1 枚");
  assert.equal(await qiRecipe.locator("[data-pill-bonus]").textContent(), "灵气产出 +2%");
  assert.match(await qiRecipe.locator("[data-pill-cost]").textContent(), /青元草 4 · 灵气 59/);
  const insightRecipe = page.locator("[data-recipe='insight']");
  await insightRecipe.locator("[data-action='craft-pill']").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.pills.insight, 1);
  assert.equal(state.cultivation > 0, true);
  assert.match(await insightRecipe.locator("[data-pill-bonus]").textContent(), /修为获取 \+2%/);
  await screenshot(page, "06-cave-alchemy.png");

  // 炼气九层：修为已满却没有筑基丹，破境按钮会把弟子引到丹房。
  await seed(page, makeSave((s, now, e) => {
    s.realm = 8; s.qi = 5000; s.herbs = 20;
    s.cultivation = e.REALMS[8].threshold;
    s.createdAt = now - 3 * 86400000;
  }));
  assert.match(await page.locator("#breakLabel").textContent(), /修为已满 · 需筑基丹，前往丹房/);
  await page.locator("#breakBtn").click();
  await settle(page, 500);
  assert.equal(await page.evaluate(() => window.YunxiuApp.getTab()), "cave");
  const pillCard = page.locator("[data-break-pill='zhuji']");
  await pillCard.waitFor({ state: "visible" });
  assert.match(await pillCard.textContent(), /筑基丹/);
  assert.match(await pillCard.locator("[data-break-cost]").textContent(), /青元草 15 · 灵气 3,500/);
  await screenshot(page, "07-breakthrough-pill.png");
  const craftPillBtn = pillCard.locator("[data-action='craft-break-pill']");
  assert.equal(await craftPillBtn.isEnabled(), true);
  await craftPillBtn.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.pills.breakthrough.zhuji, 1);
  assert.ok(state.qi >= 1500 && state.qi < 1515, "炼制筑基丹扣除 3500 灵气");
  assert.equal(state.herbs, 5);
  assert.match(await page.locator("[data-break-pill='zhuji'] [data-action='craft-break-pill']").textContent(), /已炼成 · 待破境/);
  assert.equal(await page.locator("[data-break-pill='zhuji'] [data-action='craft-break-pill']").isDisabled(), true);

  await nav(page, "practice");
  assert.match(await page.locator("#breakLabel").textContent(), /叩问天门 · 破入筑基初期/);
  await page.locator("#breakBtn").click();
  await page.waitForSelector(".breakthrough-modal");
  assert.equal(await page.locator(".ceremony-title").textContent(), "筑基初期");
  assert.match(await page.locator(".ceremony-meta").textContent(), /已服 筑基丹/);
  assert.match(await page.locator(".ceremony-eyebrow").textContent(), /丹成道基/);
  await page.locator(".breakthrough-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  state = await saved(page);
  assert.equal(state.realm, 9);
  assert.equal(state.pills.breakthrough.zhuji, 0, "筑基丹已被服用");
  assert.equal(await page.locator("#realmName").textContent(), "筑基初期");
  assert.equal(await page.locator("#chapterLabel").textContent(), "筑基");
  await closeWithCleanErrors(ctx);
});

test("云游：行程实时推进、归来的见闻与奖励、一次只访一处", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 5; s.qi = 100;
    s.travel.active = { id: "shandong", startedAt: now - 297000, endsAt: now + 1600 };
  }));
  await nav(page, "travel");
  assert.equal(await page.locator(".travel-card").count(), 4);
  assert.match(await page.locator("#journeyCard").textContent(), /青岚山麓/);
  assert.match(await page.locator("[data-journey-status]").textContent(), /尚在途中/);
  assert.equal(await page.locator("[data-journey-btn]").isDisabled(), true);
  assert.match(await page.locator("[data-travel-card='shandong'] [data-travel-button]").textContent(), /正在此间/);
  assert.match(await page.locator("[data-travel-card='gudu'] [data-travel-button]").textContent(), /行囊未归/);
  await page.waitForFunction(() => {
    const b = document.querySelector("[data-journey-btn]");
    return b && !b.disabled && b.textContent.includes("收取行囊");
  }, null, { timeout: 6000 });
  assert.equal(await page.locator("#journeyCard").evaluate((el) => el.classList.contains("is-ready")), true);
  assert.match(await page.locator("[data-journey-kicker]").textContent(), /行囊已归/);
  await screenshot(page, "08-travel-returned.png");
  await page.locator("[data-journey-btn]").click();
  await page.waitForSelector(".reward-modal");
  assert.match(await page.locator("#rewardTitle").textContent(), /行囊里多了一页山水/);
  assert.match(await page.locator(".reward-note").textContent(), /松下问童/);
  assert.match(await page.locator(".reward-summary").textContent(), /青元草 \+2/);
  assert.match(await page.locator(".reward-summary").textContent(), /见闻 1 \/ 4/);
  await screenshot(page, "09-travel-reward.png");
  await page.locator(".reward-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  let state = await saved(page);
  assert.equal(state.travel.active, null);
  assert.equal(state.travel.trips, 1);
  assert.equal(state.travel.discovered.shandong, 1);
  assert.ok(state.herbs >= 2);
  assert.equal(state.journal[0].title, "见闻 · 松下问童");
  assert.ok(state.journal[0].text.includes("童子煮茶"));

  const startBtn = page.locator("[data-travel-card='shandong'] [data-travel-button]");
  assert.match(await startBtn.textContent(), /启程/);
  assert.equal(await startBtn.isEnabled(), true);
  await startBtn.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.travel.active.id, "shandong");
  assert.ok(state.travel.active.endsAt - state.travel.active.startedAt === 300000);
  assert.match(await page.locator("[data-journey-status]").textContent(), /尚在途中/);
  const activeBtn = page.locator("[data-travel-card='shandong'] [data-travel-button]");
  assert.equal(await activeBtn.isDisabled(), true);
  assert.match(await activeBtn.textContent(), /正在此间/);
  assert.match(await page.locator("[data-travel-card='gudu'] [data-travel-button]").textContent(), /行囊未归/);
  assert.equal(await page.locator("[data-travel-card='gudu'] [data-travel-button]").isDisabled(), true);
  assert.equal(await page.locator("[data-travel-card='yunmeng'] [data-travel-button]").isDisabled(), true);
  assert.match(await page.locator("[data-travel-card='yunmeng'] [data-travel-button]").textContent(), /筑基初期开启/);
  await screenshot(page, "10-travel-active.png");
  await closeWithCleanErrors(ctx);
});

test("闭关归来：按龟息术结算，修为止于当前境界，关闭后不重复弹窗", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 2; s.qi = 100; s.herbs = 3; s.upgrades.turtle = 2;
    s.lastTick = now - 2 * 3600 * 1000;
    s.garden.plots = s.garden.plots.map(() => ({ plantedAt: now - 3 * 3600 * 1000, readyAt: now - 2 * 3600 * 1000 }));
    s.travel.active = { id: "shandong", startedAt: now - 3 * 3600 * 1000, endsAt: now - 2 * 3600 * 1000 };
  }), true);
  await page.waitForSelector(".offline-modal");
  assert.equal(await page.locator("#offlineTitle").textContent(), "闭关归来");
  assert.match(await page.locator(".offline-duration").textContent(), /2 小时/);
  assert.match(await page.locator(".offline-modal").textContent(), /56%/);
  assert.match(await page.locator(".offline-modal").textContent(), /3 畦青元草成熟/);
  assert.match(await page.locator(".offline-modal").textContent(), /云游的行囊已经归来/);
  const tiles = await page.locator(".offline-modal .reward-tile").allTextContents();
  assert.equal(tiles.length, 2);
  assert.match(tiles[0], /灵气所得/);
  assert.match(tiles[1], /修为所悟/);
  await screenshot(page, "11-offline-return.png");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), "true");
  await page.locator(".offline-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);
  const state = await saved(page);
  assert.equal(state.realm, 2, "离线不会自动破境");
  assert.equal(state.cultivation, REALMS[2].threshold, "离线修为止于当前境界上限");
  const effects = Game.getEffects(state);
  assert.ok(state.qi > 100 + effects.qiPerSec * 3600, "两小时按 56% 结算并保留在线零头");
  assert.ok(state.qi < 100 + effects.qiPerSec * 5000, "离线收益不应按 100% 结算");
  await page.waitForTimeout(350);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await settle(page, 300);
  assert.equal(await page.locator(".offline-modal").count(), 0, "保存后刷新不再弹窗");
  await closeWithCleanErrors(ctx);
});

test("设置、声音开关、二次确认重修与弹层键盘焦点", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await tapBreath(page);
  await page.locator("#quickSoundBtn").click();
  assert.equal(await page.locator("#quickSoundBtn").getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("#quickSoundIcon").getAttribute("href"), "#icon-sound-off");
  await page.locator("[data-action='open-settings']").click();
  await page.waitForSelector(".modal-sheet");
  assert.equal(await page.locator("[data-action='setting-sound']").getAttribute("aria-checked"), "false");
  await page.locator("[data-action='setting-sound']").click();
  assert.equal(await page.locator("[data-action='setting-sound']").getAttribute("aria-checked"), "true");
  await page.locator("[data-action='setting-haptic']").click();
  assert.equal(await page.locator("[data-action='setting-haptic']").getAttribute("aria-checked"), "false");
  await screenshot(page, "12-settings.png");
  const beforeReset = await saved(page);
  assert.equal(beforeReset.settings.sound, true);
  assert.equal(beforeReset.settings.haptic, false);
  assert.equal(beforeReset.taps, 1);

  // Esc 只应关闭弹层，不误触其余界面。
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);

  await page.locator("[data-action='open-settings']").click();
  await page.waitForSelector(".modal-sheet");
  const reset = page.locator("[data-action='reset-save']");
  await reset.click();
  assert.equal(await reset.textContent(), "再点一次，散去此世修为");
  assert.equal(await reset.evaluate((el) => el.classList.contains("is-armed")), true);
  assert.equal(await page.locator(".modal-sheet").isVisible(), true, "第一次点击只是确认，不重置");
  await reset.click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 200);
  const afterReset = await saved(page);
  assert.equal(afterReset.realm, 0);
  assert.equal(afterReset.taps, 0);
  assert.equal(afterReset.qi < 1, true);
  assert.equal(afterReset.settings.sound, true, "重修后设置回到默认");
  assert.equal(afterReset.settings.haptic, true);
  assert.equal(await page.locator("#realmName").textContent(), "炼气一层");
  assert.equal(await page.locator("#quickSoundBtn").getAttribute("aria-pressed"), "true");
  assert.match(await page.locator("#toast").textContent(), /前尘已散/);
  await closeWithCleanErrors(ctx);
});

test("高境界与多视口：四页无横向溢出，截图留档", async () => {
  function richSave() {
    return makeSave((s, now, e) => {
      s.createdAt = now - 17 * 86400000;
      s.realm = 12;
      s.qi = 2345678;
      s.herbs = 128;
      s.cultivation = e.REALMS[12].threshold * 0.36;
      s.upgrades = { breathing: 18, array: 17, marrow: 10, turtle: 6 };
      s.pills.qi = 12; s.pills.insight = 8;
      s.garden.level = 4; s.garden.harvests = 55;
      s.garden.plots = [
        { plantedAt: now - 120000, readyAt: now - 5000 },
        { plantedAt: now - 30000, readyAt: now + 56000 },
        { plantedAt: null, readyAt: null }
      ];
      s.travel.discovered = { shandong: 4, gudu: 2, yunmeng: 1, guixu: 0 };
      s.travel.trips = 7;
      s.travel.active = { id: "gudu", startedAt: now - 300000, endsAt: now + 420000 };
      s.flags.guideDismissed = true;
      s.taps = 12345; s.breakthroughs = 12;
      e.Game.addJournal(s, "realm", "破境 · 金丹初期", REALMS[12].quote, now - 2 * 3600 * 1000, "破境");
      e.Game.addJournal(s, "travel", "见闻 · 残桥", TRAVELS[1].notes[2].text, now - 5 * 3600 * 1000, "落霞古渡");
      e.Game.addJournal(s, "pill", "丹成 · 结金丹", "一点金性，凝作丹田明珠。", now - 9 * 3600 * 1000, "丹房");
    });
  }

  const viewports = [{ width: 360, height: 740 }, { width: 393, height: 851 }, { width: 430, height: 932 }];
  for (const vp of viewports) {
    const ctx = await openPage({ viewport: vp });
    const { page } = ctx;
    await seed(page, richSave());
    for (const tab of ["practice", "scrolls", "cave", "travel"]) {
      await nav(page, tab);
      const layout = await page.evaluate((currentTab) => {
        const pageEl = document.querySelector(`.page[data-page="${currentTab}"]`);
        const main = document.querySelector("#mainScroll");
        const bad = [...pageEl.querySelectorAll("button")]
          .filter((b) => b.offsetParent !== null)
          .map((b) => ({ action: b.getAttribute("data-action"), rect: b.getBoundingClientRect() }))
          .filter((x) => x.rect.left < -1 || x.rect.right > innerWidth + 1);
        return {
          innerWidth,
          docOverflow: document.documentElement.scrollWidth - innerWidth,
          pageOverflow: pageEl.scrollWidth - pageEl.clientWidth,
          mainOverflow: main.scrollWidth - main.clientWidth,
          badButtons: bad.map((b) => b.action)
        };
      }, tab);
      assert.ok(layout.docOverflow <= 1, `${vp.width}px ${tab}: 文档横向溢出 ${layout.docOverflow}`);
      assert.ok(layout.pageOverflow <= 1, `${vp.width}px ${tab}: 页面横向溢出 ${layout.pageOverflow}`);
      assert.ok(layout.mainOverflow <= 1, `${vp.width}px ${tab}: 主区横向溢出 ${layout.mainOverflow}`);
      assert.deepEqual(layout.badButtons, [], `${vp.width}px ${tab}: 按钮超出视口`);
      if (vp.width === 393) {
        if (tab === "practice") {
          assert.equal(await page.locator("#realmName").textContent(), "金丹初期");
          assert.match(await page.locator("#breakLabel").textContent(), /尚需/);
          assert.ok((await page.locator("#cultValue").textContent()).length > 0);
        } else if (tab === "scrolls") {
          assert.match(await page.locator("[data-upgrade-card='turtle'] [data-upgrade-level]").textContent(), /第 6 重/);
        } else if (tab === "cave") {
          assert.equal(await page.locator("[data-plot][data-stage='ready']").count(), 1);
          assert.equal(await page.locator("[data-plot][data-stage='growing']").count(), 1);
          assert.equal(await page.locator("[data-plot][data-stage='empty']").count(), 1);
          assert.match(await page.locator("[data-garden-tag]").textContent(), /每畦 3 株/);
        } else if (tab === "travel") {
          assert.match(await page.locator("#journeyCard").textContent(), /落霞古渡/);
          assert.match(await page.locator("[data-discovery-count]").first().textContent(), /4 \/ 4/);
        }
        await screenshot(page, `rich-393-${tab}.png`);
      }
      if (vp.width === 360 && (tab === "cave" || tab === "practice")) {
        await screenshot(page, `rich-360-${tab}.png`);
      }
    }
    await closeWithCleanErrors(ctx);
  }
});
